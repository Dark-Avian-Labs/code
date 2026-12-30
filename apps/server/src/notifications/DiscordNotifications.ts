import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import type { Project } from "@t3tools/contracts/project";
import type { DiscordWebhookTestResult } from "@t3tools/contracts/server";
import { parseDiscordWebhookUrl } from "@t3tools/contracts/settings";
import {
  projectThreadAwarenessV2,
  subagentUserWait,
  turnItemCanChangeUserWait,
  type AgentAwarenessPhase,
  type SubagentRequestAwareness,
} from "@t3tools/shared/agentAwareness";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { turnItemUpdateCanEndBackgroundWork } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import { makeForegroundWorkTracker } from "../orchestration-v2/foregroundWork.ts";
import type { AgentAwarenessThread } from "../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { isSnoozed } from "../orchestration-v2/ThreadSettlementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { forkParked } from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";

type DiscordNotificationPhase =
  | "completed"
  | "failed"
  | "waiting_for_approval"
  | "waiting_for_input";

const WEBHOOK_TIMEOUT = "10 seconds";
const ZERO_DELAY_FLOOR_MS = 2_000;
const BACKGROUND_WAKE_FLOOR_MS = 5_000;
const ZERO_DELAY_SUPPRESS_WINDOW_MS = 60_000;
const MAX_HANDLED_KEYS = 5_000;
const MAX_TITLE_LENGTH = 256;
const MAX_RETRY_AFTER_SECONDS = 30;
const DEFAULT_RETRY_AFTER_SECONDS = 2;

const PHASE_EMBED_META: Record<
  DiscordNotificationPhase,
  { readonly title: string; readonly color: number }
> = {
  completed: { title: "Thread completed", color: 0x22c55e },
  failed: { title: "Thread failed", color: 0xef4444 },
  waiting_for_approval: { title: "Approval needed", color: 0xf59e0b },
  waiting_for_input: { title: "Input needed", color: 0xf59e0b },
};

const TEST_EMBED_COLOR = 0x5865f2;

export interface DiscordWebhookPayload {
  readonly username: string;
  readonly embeds: ReadonlyArray<{
    readonly title: string;
    readonly description: string;
    readonly color: number;
    readonly fields: ReadonlyArray<{
      readonly name: string;
      readonly value: string;
      readonly inline: boolean;
    }>;
    readonly timestamp: string;
    readonly footer: { readonly text: string };
  }>;
}

export class DiscordWebhookTest extends Context.Service<
  DiscordWebhookTest,
  {
    readonly testWebhook: Effect.Effect<DiscordWebhookTestResult>;
  }
>()("t3/notifications/DiscordNotifications/DiscordWebhookTest") {}

export class DiscordNotifications extends Context.Service<
  DiscordNotifications,
  {
    readonly start: () => Effect.Effect<void, never, Scope.Scope>;
  }
>()("t3/notifications/DiscordNotifications") {}

function isNotifiablePhase(phase: AgentAwarenessPhase): phase is DiscordNotificationPhase {
  return (
    phase === "completed" ||
    phase === "failed" ||
    phase === "waiting_for_approval" ||
    phase === "waiting_for_input"
  );
}

function truncateText(text: string, maxLength: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, Math.max(0, maxLength - 3))}...`;
}

function resolveMachineLabel(environmentName: string, hostname: string): string {
  const trimmed = environmentName.trim();
  return trimmed.length > 0 ? trimmed : hostname;
}

function isUserReactionEvent(event: OrchestrationV2DomainEvent): boolean {
  switch (event.type) {
    case "thread.visit-recorded":
      // Passive 60s streaming watermark ticks omit `opens`; only real thread opens count.
      return event.payload.opens !== undefined;
    case "thread.created":
      return (
        event.payload.historyOrigin !== "v1_import" &&
        event.payload.createdBy === "user" &&
        (event.payload.creationSource === "web" || event.payload.creationSource === "mobile")
      );
    case "message.updated":
      return (
        event.payload.role === "user" &&
        event.payload.createdBy === "user" &&
        event.payload.scheduledTaskId === undefined &&
        event.payload.idleCompaction === undefined &&
        event.payload.senderThreadId === undefined &&
        event.payload.linkedSender === undefined
      );
    case "runtime-request.updated":
      return (
        event.payload.status === "resolved" &&
        event.payload.kind !== "auth_refresh" &&
        (event.payload.answers !== undefined ||
          event.payload.decision !== undefined ||
          event.payload.feedback !== undefined)
      );
    case "thread.settled":
    case "thread.unsettled":
    case "thread.archived":
    case "thread.unarchived":
    case "thread.snoozed":
    case "thread.unsnoozed":
    case "thread.marked-unread":
    case "thread.pinned":
    case "thread.unpinned":
      return true;
    default:
      return false;
  }
}

function shouldEvaluateDiscordEvent(
  event: OrchestrationV2DomainEvent,
  foreground: boolean,
): boolean {
  if (event.type === "thread.created" && event.payload.historyOrigin === "v1_import") {
    return false;
  }
  switch (event.type) {
    case "thread.created":
    case "thread.archived":
    case "thread.unarchived":
    case "thread.deleted":
    case "thread.metadata-updated":
    case "thread.pull-request-link-updated":
    case "thread.pull-request-synced":
    case "thread.issue-synced":
    case "thread.settled":
    case "thread.model-selection-updated":
    case "thread.provider-switched":
    case "thread.visited":
    case "thread.visit-recorded":
    case "thread.snoozed":
    case "thread.unsnoozed":
    case "run.created":
    case "run.updated":
    case "runtime-request.updated":
    case "subagent.updated":
    case "provider-thread.updated":
      return true;
    case "turn-item.updated":
      return (
        turnItemCanChangeUserWait(event.payload) ||
        (!foreground && turnItemUpdateCanEndBackgroundWork(event.payload))
      );
    default:
      return false;
  }
}

function discordNotificationKey(
  phase: DiscordNotificationPhase,
  latestRunId: AgentAwarenessThread["latestRunId"],
  waitRequestId: string | null,
): string {
  if (phase === "completed" || phase === "failed") {
    return `${phase}:${latestRunId ?? ""}`;
  }
  return `${phase}:${waitRequestId ?? latestRunId ?? ""}`;
}

function isThreadTerminalEventSeen(
  thread: Pick<AgentAwarenessThread, "lastVisitedAt" | "latestRunCompletedAt" | "updatedAt">,
  phase: DiscordNotificationPhase,
): boolean {
  if (phase === "waiting_for_approval" || phase === "waiting_for_input") {
    return false;
  }
  if (thread.lastVisitedAt == null) return false;
  const eventAt = thread.latestRunCompletedAt ?? thread.updatedAt;
  return DateTime.toEpochMillis(thread.lastVisitedAt) >= DateTime.toEpochMillis(eventAt);
}

function isCompletionSnoozed(
  thread: AgentAwarenessThread,
  phase: DiscordNotificationPhase,
): boolean {
  if (phase !== "completed" || thread.latestRunCompletedAt == null) return false;
  const completedAt = DateTime.toEpochMillis(thread.latestRunCompletedAt);
  if (thread.snoozedAt != null && completedAt < DateTime.toEpochMillis(thread.snoozedAt)) {
    return false;
  }
  return isSnoozed(thread, completedAt);
}

function buildDiscordThreadEmbedPayload(input: {
  readonly phase: DiscordNotificationPhase;
  readonly threadTitle: string;
  readonly projectTitle: string;
  readonly machineLabel: string;
  readonly modelTitle: string;
  readonly timestamp: string;
}): DiscordWebhookPayload {
  const meta = PHASE_EMBED_META[input.phase];
  return {
    username: "DAL Code",
    embeds: [
      {
        title: meta.title,
        description: truncateText(input.threadTitle || "Untitled thread", MAX_TITLE_LENGTH),
        color: meta.color,
        fields: [
          {
            name: "Project",
            value: truncateText(input.projectTitle || "Unknown", 128),
            inline: true,
          },
          {
            name: "Machine",
            value: truncateText(input.machineLabel || "Unknown", 128),
            inline: true,
          },
          {
            name: "Model",
            value: truncateText(input.modelTitle || "Unknown", 128),
            inline: true,
          },
        ],
        timestamp: input.timestamp,
        footer: { text: "DAL Code" },
      },
    ],
  };
}

function buildDiscordTestEmbedPayload(input: {
  readonly machineLabel: string;
  readonly timestamp: string;
}): DiscordWebhookPayload {
  return {
    username: "DAL Code",
    embeds: [
      {
        title: "Test notification",
        description: "Discord webhook notifications are configured for this environment.",
        color: TEST_EMBED_COLOR,
        fields: [
          {
            name: "Machine",
            value: truncateText(input.machineLabel || "Unknown", 128),
            inline: true,
          },
        ],
        timestamp: input.timestamp,
        footer: { text: "DAL Code" },
      },
    ],
  };
}

function parseRetryAfterSeconds(header: string | undefined): number {
  if (header === undefined) return DEFAULT_RETRY_AFTER_SECONDS;
  const parsed = Number.parseFloat(header);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_RETRY_AFTER_SECONDS;
  return Math.min(Math.max(parsed, 1), MAX_RETRY_AFTER_SECONDS);
}

const sendWebhookOnce = (
  httpClient: HttpClient.HttpClient,
  url: string,
  payload: DiscordWebhookPayload,
) => {
  const request = HttpClientRequest.post(url).pipe(HttpClientRequest.bodyJsonUnsafe(payload));
  // Disable tracing and header propagation so webhook URLs/tokens never enter spans or logs.
  return HttpClient.withScope(httpClient)
    .execute(request)
    .pipe(
      Effect.map((response) => ({
        status: response.status,
        retryAfter: response.headers["retry-after"],
      })),
      Effect.scoped,
      Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
      Effect.withTracerEnabled(false),
      Effect.timeoutOption(WEBHOOK_TIMEOUT),
      Effect.option,
    );
};

export const postDiscordWebhook = Effect.fn("DiscordNotifications.postWebhook")(function* (
  httpClient: HttpClient.HttpClient,
  rawUrl: string,
  payload: DiscordWebhookPayload,
  options: { readonly retryOnRateLimit: boolean },
): Effect.fn.Return<DiscordWebhookTestResult> {
  if (rawUrl.trim() === "") {
    return { _tag: "NotConfigured" };
  }
  const url = parseDiscordWebhookUrl(rawUrl);
  if (url === null) {
    return { _tag: "InvalidUrl" };
  }
  const attempt = yield* sendWebhookOnce(httpClient, url, payload);
  if (Option.isNone(attempt)) {
    return { _tag: "Unreachable", timedOut: false };
  }
  if (Option.isNone(attempt.value)) {
    return { _tag: "Unreachable", timedOut: true };
  }
  const { status, retryAfter } = attempt.value.value;
  if (status >= 200 && status < 300) {
    return { _tag: "Sent" };
  }
  if (status === 429 && options.retryOnRateLimit) {
    const retrySeconds = parseRetryAfterSeconds(retryAfter);
    yield* Effect.sleep(Duration.seconds(retrySeconds));
    const retry = yield* sendWebhookOnce(httpClient, url, payload);
    if (Option.isNone(retry)) {
      return { _tag: "Unreachable", timedOut: false };
    }
    if (Option.isNone(retry.value)) {
      return { _tag: "Unreachable", timedOut: true };
    }
    const retryStatus = retry.value.value.status;
    if (retryStatus >= 200 && retryStatus < 300) {
      return { _tag: "Sent" };
    }
    return { _tag: "Rejected", status: retryStatus, rateLimited: retryStatus === 429 };
  }
  return { _tag: "Rejected", status, rateLimited: status === 429 };
});

interface WaitingChild {
  readonly topLevelThreadId: ThreadId;
}

interface SubagentWait extends SubagentRequestAwareness {
  readonly child: WaitingChild;
}

const waitingUser = (thread: AgentAwarenessThread | null) =>
  thread !== null && thread.archivedAt === null ? subagentUserWait(thread) : null;

const makeWebhookTest = Effect.gen(function* () {
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const httpClient = yield* HttpClient.HttpClient;
  const hostname = yield* HostProcess.Hostname;

  const testWebhook: DiscordWebhookTest["Service"]["testWebhook"] = Effect.gen(function* () {
    const settings = yield* serverSettings.getSettings.pipe(Effect.orElseSucceed(() => null));
    if (settings === null) {
      return { _tag: "Unreachable", timedOut: false } as const;
    }
    const timestamp = DateTime.formatIso(yield* DateTime.now);
    const payload = buildDiscordTestEmbedPayload({
      machineLabel: resolveMachineLabel(settings.environmentName, hostname),
      timestamp,
    });
    return yield* postDiscordWebhook(
      httpClient,
      settings.discordNotifications.webhookUrl,
      payload,
      {
        retryOnRateLimit: false,
      },
    );
  }).pipe(Effect.withSpan("DiscordWebhookTest.testWebhook"));

  return DiscordWebhookTest.of({ testWebhook });
});

export const layerWebhookTest = Layer.effect(DiscordWebhookTest, makeWebhookTest);

export interface DiscordNotificationsSource {
  readonly threads: Pick<
    ThreadManagement.ThreadManagementService["Service"],
    "getAgentAwarenessSnapshot" | "streamReactorEvents"
  >;
  readonly projects: Pick<ProjectService.ProjectService["Service"], "getById" | "snapshot">;
}

interface PendingNotification {
  readonly key: string;
  readonly scheduledAtMs: number;
  readonly fiber: Fiber.Fiber<void>;
}

/** @public */
export const makeWithSource = Effect.fn("DiscordNotifications.makeWithSource")(function* ({
  threads,
  projects,
}: DiscordNotificationsSource) {
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const serverEnvironment = yield* ServerEnvironment.ServerEnvironmentIdentity;
  const hostname = yield* HostProcess.Hostname;
  const httpClient = yield* HttpClient.HttpClient;
  const serviceScope = yield* Effect.scope;

  const pending = new Map<ThreadId, PendingNotification>();
  // ponytail: Insertion-ordered cap bounds memory across long uptimes; move to SQLite if dedupe must survive restarts.
  const handledKeys = new Set<string>();
  const subagentRequests = new Map<ThreadId, WaitingChild>();
  let lastUserActivityAtMs = 0;

  const recordHandled = (key: string) => {
    if (handledKeys.has(key)) return;
    handledKeys.add(key);
    if (handledKeys.size > MAX_HANDLED_KEYS) {
      const oldest = handledKeys.values().next().value;
      if (oldest !== undefined) handledKeys.delete(oldest);
    }
  };

  // Untraced: called per event and on cleanup inside enclosing service spans.
  const cancelPending = Effect.fnUntraced(function* (threadId: ThreadId) {
    const existing = pending.get(threadId);
    if (existing === undefined) return;
    pending.delete(threadId);
    yield* Fiber.interrupt(existing.fiber);
  });

  const cancelAllPending = Effect.fnUntraced(function* () {
    const entries = [...pending.values()];
    pending.clear();
    yield* Effect.forEach(entries, (entry) => Fiber.interrupt(entry.fiber), { discard: true });
  });

  const readAwarenessThread = (threadId: ThreadId) =>
    threads
      .getAgentAwarenessSnapshot(threadId)
      .pipe(Effect.map((snapshot) => snapshot.threads[0] ?? null));

  const readSettings = serverSettings.getSettings.pipe(Effect.orElseSucceed(() => null));

  // Untraced: runs per event inside stream evaluation.
  const findTopLevelThreadId = Effect.fnUntraced(function* (child: AgentAwarenessThread) {
    const seen = new Set<ThreadId>([child.id]);
    let current: AgentAwarenessThread | null = child;
    while (
      current?.lineage.relationshipToParent === "subagent" ||
      current?.lineage.sideChat === true
    ) {
      const parentId: ThreadId | null = current.lineage.parentThreadId;
      if (parentId === null || seen.has(parentId)) return null;
      seen.add(parentId);
      current = yield* readAwarenessThread(parentId).pipe(Effect.orElseSucceed(() => null));
    }
    return current?.id ?? null;
  });

  const currentSubagentRequestFor = Effect.fnUntraced(function* (topLevelThreadId: ThreadId) {
    let best: SubagentWait | null = null;
    for (const [childId, entry] of subagentRequests) {
      if (entry.topLevelThreadId !== topLevelThreadId) continue;
      const child = yield* readAwarenessThread(childId).pipe(Effect.orElseSucceed(() => null));
      const wait = waitingUser(child);
      if (child === null || wait === null) {
        subagentRequests.delete(childId);
        continue;
      }
      if (best === null || DateTime.isGreaterThan(child.updatedAt, best.updatedAt)) {
        best = {
          child: entry,
          requestId: wait.id,
          updatedAt: child.updatedAt,
          waitsForInput: wait.waitsForInput,
        };
      }
    }
    return best;
  });

  const resolveEvaluation = (
    environmentId: EnvironmentId,
    thread: AgentAwarenessThread,
    project: Project,
    pendingSubagentRequest: SubagentWait | null,
  ) => {
    const awarenessInput = { environmentId, project, thread };
    const state = projectThreadAwarenessV2({
      ...awarenessInput,
      pendingSubagentRequest,
    });
    if (state === null || !isNotifiablePhase(state.phase)) {
      return null;
    }
    const childDrivesWait =
      pendingSubagentRequest !== null &&
      state.phase !== projectThreadAwarenessV2(awarenessInput)?.phase;
    const ownRequest = thread.pendingRuntimeRequest;
    const waitRequestId =
      (childDrivesWait ? pendingSubagentRequest?.requestId : null) ??
      (ownRequest !== null && ownRequest.kind !== "auth_refresh" ? ownRequest.id : null);
    return {
      state,
      phase: state.phase,
      key: discordNotificationKey(state.phase, thread.latestRunId, waitRequestId),
    };
  };

  const deliverPending = Effect.fn("DiscordNotifications.deliverPending")(function* (
    threadId: ThreadId,
    expectedKey: string,
    scheduledAtMs: number,
  ) {
    const active = pending.get(threadId);
    if (
      active === undefined ||
      active.key !== expectedKey ||
      active.scheduledAtMs !== scheduledAtMs
    ) {
      return;
    }
    pending.delete(threadId);

    const settings = yield* readSettings;
    if (settings === null) return;
    const config = settings.discordNotifications;
    if (!config.enabled || parseDiscordWebhookUrl(config.webhookUrl) === null) return;

    const nowMs = yield* Clock.currentTimeMillis;
    if (config.suppressWhenActive) {
      const suppressed =
        config.delayMinutes > 0
          ? lastUserActivityAtMs >= scheduledAtMs
          : lastUserActivityAtMs > 0 &&
            nowMs - lastUserActivityAtMs < ZERO_DELAY_SUPPRESS_WINDOW_MS;
      if (suppressed) {
        recordHandled(expectedKey);
        return;
      }
    }

    const thread = yield* readAwarenessThread(threadId).pipe(Effect.orElseSucceed(() => null));
    if (thread === null || thread.archivedAt !== null) return;
    const project = yield* projects
      .getById(thread.projectId)
      .pipe(Effect.orElseSucceed(() => Option.none<Project>()));
    if (Option.isNone(project)) return;

    const environmentId = yield* serverEnvironment.getEnvironmentId;
    const pendingSubagentRequest = yield* currentSubagentRequestFor(threadId);
    const resolved = resolveEvaluation(
      environmentId,
      thread,
      project.value,
      pendingSubagentRequest,
    );
    if (resolved === null || resolved.key !== expectedKey) return;
    if (config.onlyWhenNeeded && resolved.phase === "completed") return;
    if (
      isCompletionSnoozed(thread, resolved.phase) ||
      isThreadTerminalEventSeen(thread, resolved.phase)
    ) {
      recordHandled(expectedKey);
      return;
    }

    recordHandled(expectedKey);
    const payload = buildDiscordThreadEmbedPayload({
      phase: resolved.phase,
      threadTitle: resolved.state.threadTitle,
      projectTitle: resolved.state.projectTitle,
      machineLabel: resolveMachineLabel(settings.environmentName, hostname),
      modelTitle: resolved.state.modelTitle,
      timestamp: DateTime.formatIso(yield* DateTime.now),
    });
    const result = yield* postDiscordWebhook(httpClient, config.webhookUrl, payload, {
      retryOnRateLimit: true,
    });
    if (result._tag !== "Sent") {
      yield* Effect.logWarning("discord notification delivery failed", {
        threadId,
        phase: resolved.phase,
        result: result._tag,
        ...(result._tag === "Rejected" ? { status: result.status } : {}),
        ...(result._tag === "Unreachable" ? { timedOut: result.timedOut } : {}),
      });
    }
  });

  // Untraced: called per event from streamReactorEvents.
  const evaluateThread = Effect.fnUntraced(function* (threadId: ThreadId): Effect.fn.Return<void> {
    const thread = yield* readAwarenessThread(threadId).pipe(Effect.orElseSucceed(() => null));
    const wait = waitingUser(thread);
    const previousChild = subagentRequests.get(threadId);
    if (thread === null || wait === null) {
      if (previousChild !== undefined) {
        subagentRequests.delete(threadId);
        yield* evaluateThread(previousChild.topLevelThreadId);
      }
    } else {
      const topLevelThreadId =
        previousChild?.topLevelThreadId ?? (yield* findTopLevelThreadId(thread));
      if (topLevelThreadId !== null && topLevelThreadId !== threadId) {
        if (previousChild === undefined) {
          subagentRequests.set(threadId, { topLevelThreadId });
        }
        yield* evaluateThread(topLevelThreadId);
      }
    }

    const settings = yield* readSettings;
    if (settings === null) return;
    const config = settings.discordNotifications;
    if (!config.enabled || parseDiscordWebhookUrl(config.webhookUrl) === null) {
      yield* cancelPending(threadId);
      return;
    }
    if (thread === null || thread.archivedAt !== null) {
      yield* cancelPending(threadId);
      return;
    }
    const project = yield* projects
      .getById(thread.projectId)
      .pipe(Effect.orElseSucceed(() => Option.none<Project>()));
    if (Option.isNone(project)) {
      yield* cancelPending(threadId);
      return;
    }

    const environmentId = yield* serverEnvironment.getEnvironmentId;
    const pendingSubagentRequest = yield* currentSubagentRequestFor(threadId);
    const resolved = resolveEvaluation(
      environmentId,
      thread,
      project.value,
      pendingSubagentRequest,
    );
    if (resolved === null) {
      yield* cancelPending(threadId);
      return;
    }
    if (isCompletionSnoozed(thread, resolved.phase)) {
      recordHandled(resolved.key);
      yield* cancelPending(threadId);
      return;
    }
    if (config.onlyWhenNeeded && resolved.phase === "completed") {
      yield* cancelPending(threadId);
      return;
    }
    if (isThreadTerminalEventSeen(thread, resolved.phase)) {
      recordHandled(resolved.key);
      yield* cancelPending(threadId);
      return;
    }
    if (handledKeys.has(resolved.key)) {
      yield* cancelPending(threadId);
      return;
    }
    if (pending.get(threadId)?.key === resolved.key) {
      return;
    }

    yield* cancelPending(threadId);
    const floorMs =
      thread.latestRunBackgroundWake === true ? BACKGROUND_WAKE_FLOOR_MS : ZERO_DELAY_FLOOR_MS;
    const sleepMs = Math.max(config.delayMinutes * 60_000, floorMs);
    const scheduledAtMs = yield* Clock.currentTimeMillis;
    const fiber = yield* Effect.sleep(Duration.millis(sleepMs)).pipe(
      Effect.andThen(deliverPending(threadId, resolved.key, scheduledAtMs)),
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.void
          : Effect.logWarning("discord notification task failed", {
              threadId,
              phase: resolved.phase,
            }),
      ),
      Effect.forkIn(serviceScope),
    );
    pending.set(threadId, { key: resolved.key, scheduledAtMs, fiber });
  });

  const seedInitialState = Effect.fn("DiscordNotifications.seedInitialState")(function* () {
    const [threadSnapshot, projectSnapshot] = yield* Effect.all([
      threads.getAgentAwarenessSnapshot().pipe(Effect.orElseSucceed(() => ({ threads: [] }))),
      projects.snapshot.pipe(Effect.orElseSucceed(() => ({ projects: [] }))),
    ]);
    const environmentId = yield* serverEnvironment.getEnvironmentId;
    const projectById = new Map(projectSnapshot.projects.map((project) => [project.id, project]));
    const threadById = new Map(threadSnapshot.threads.map((thread) => [thread.id, thread]));

    const findParentFromMap = (child: AgentAwarenessThread): ThreadId | null => {
      const seen = new Set<ThreadId>([child.id]);
      let current: AgentAwarenessThread | undefined = child;
      while (
        current?.lineage.relationshipToParent === "subagent" ||
        current?.lineage.sideChat === true
      ) {
        const parentId: ThreadId | null = current.lineage.parentThreadId;
        if (parentId === null || seen.has(parentId)) return null;
        seen.add(parentId);
        current = threadById.get(parentId);
      }
      return current?.id ?? null;
    };

    const bestChildByParent = new Map<ThreadId, SubagentWait>();
    for (const thread of threadSnapshot.threads) {
      const wait = waitingUser(thread);
      if (wait === null) continue;
      const topLevelThreadId = findParentFromMap(thread);
      if (topLevelThreadId === null || topLevelThreadId === thread.id) continue;
      const entry = { topLevelThreadId };
      subagentRequests.set(thread.id, entry);
      const existing = bestChildByParent.get(topLevelThreadId);
      if (existing === undefined || DateTime.isGreaterThan(thread.updatedAt, existing.updatedAt)) {
        bestChildByParent.set(topLevelThreadId, {
          child: entry,
          requestId: wait.id,
          updatedAt: thread.updatedAt,
          waitsForInput: wait.waitsForInput,
        });
      }
    }

    for (const thread of threadSnapshot.threads) {
      const project = projectById.get(thread.projectId);
      if (project === undefined) continue;
      const resolved = resolveEvaluation(
        environmentId,
        thread,
        project,
        bestChildByParent.get(thread.id) ?? null,
      );
      if (resolved !== null) {
        recordHandled(resolved.key);
      }
    }
  });

  const start: DiscordNotifications["Service"]["start"] = Effect.fn("DiscordNotifications.start")(
    function* () {
      const changes = yield* serverSettings.subscribeChanges;
      yield* forkParked(
        Stream.runForEach(changes, (next) => {
          const config = next.discordNotifications;
          if (!config.enabled || parseDiscordWebhookUrl(config.webhookUrl) === null) {
            return cancelAllPending();
          }
          return Effect.void;
        }),
      );

      yield* seedInitialState();

      const isForegroundItem = makeForegroundWorkTracker();
      yield* forkParked(
        Stream.runForEach(threads.streamReactorEvents("withTurnItems"), (event) =>
          Effect.gen(function* () {
            if (isUserReactionEvent(event)) {
              const nowMs = yield* Clock.currentTimeMillis;
              lastUserActivityAtMs = nowMs;
              const settings = yield* readSettings;
              if (settings?.discordNotifications.suppressWhenActive === true) {
                for (const [threadId, entry] of pending) {
                  if (entry.scheduledAtMs <= nowMs) {
                    recordHandled(entry.key);
                    pending.delete(threadId);
                    yield* Fiber.interrupt(entry.fiber);
                  }
                }
              }
            }
            if (shouldEvaluateDiscordEvent(event, isForegroundItem(event))) {
              yield* evaluateThread(event.threadId);
            }
          }),
        ),
      );
    },
  );

  return DiscordNotifications.of({ start });
});

const make = Effect.gen(function* () {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const projects = yield* ProjectService.ProjectService;
  return yield* makeWithSource({ threads, projects });
});

export const layer = Layer.effect(DiscordNotifications, make);
