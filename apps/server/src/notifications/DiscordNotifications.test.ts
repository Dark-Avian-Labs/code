import { assert, describe, it } from "@effect/vitest";
import {
  CommandId,
  EnvironmentId,
  EventId,
  MessageId,
  ProjectId,
  RunId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import type { Project } from "@t3tools/contracts/project";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { DiscordNotificationSettings } from "@t3tools/contracts/settings";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import type { AgentAwarenessThread } from "../orchestration-v2/ProjectionStore.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as DiscordNotifications from "./DiscordNotifications.ts";

const WEBHOOK_URL = "https://discord.com/api/webhooks/123456789/test-secret-token";
const ENV_ID = EnvironmentId.make("env-test");
const PROJECT_ID = ProjectId.make("proj-1");
const THREAD_A = ThreadId.make("thread-a");
const THREAD_B = ThreadId.make("thread-b");
const BASE_TIME = "2026-12-30T12:00:00.000Z";
const COMPLETED_TIME = "2026-12-30T12:01:00.000Z";

function makeThread(overrides: Partial<AgentAwarenessThread> = {}): AgentAwarenessThread {
  return {
    id: THREAD_A,
    projectId: PROJECT_ID,
    title: "Refactor notifications",
    lineage: { rootThreadId: THREAD_A, parentThreadId: null, relationshipToParent: null },
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5" },
    settledOverride: null,
    updatedAt: DateTime.makeUnsafe(BASE_TIME),
    status: "running",
    activityRunStatus: null,
    latestRunCompletedAt: null,
    latestRunStopRequested: false,
    latestRunBackgroundWake: false,
    latestRunQuiet: false,
    pendingRuntimeRequest: null,
    pendingBackgroundTasks: [],
    creationSource: "web",
    archivedAt: null,
    lastVisitedAt: null,
    snoozedUntil: null,
    snoozedAt: null,
    pendingGuestMessageCount: 0,
    activeRunId: RunId.make("run-1"),
    latestRunId: RunId.make("run-1"),
    hasActionableProposedPlan: false,
    runningSubagentCount: 0,
    ...overrides,
  };
}

let nextEventSeq = 0;

function makeEvent(
  threadId: ThreadId,
  type: OrchestrationV2DomainEvent["type"],
  payload: unknown = {},
): OrchestrationV2DomainEvent {
  return {
    sequence: 1,
    eventId: EventId.make(`evt-${(nextEventSeq += 1)}`),
    commandId: CommandId.make("cmd-1"),
    type,
    threadId,
    providerInstanceId: ProviderInstanceId.make("codex"),
    occurredAt: DateTime.makeUnsafe(COMPLETED_TIME),
    payload,
  } as unknown as OrchestrationV2DomainEvent;
}

interface CapturedWebhook {
  readonly url: string;
  readonly body: DiscordNotifications.DiscordWebhookPayload;
}

const makeHarness = Effect.fnUntraced(function* (options: {
  readonly discord?: Partial<DiscordNotificationSettings>;
  readonly environmentName?: string;
  readonly initialThreads?: ReadonlyArray<AgentAwarenessThread>;
  readonly respond?: (attempt: number) => Response | "transport-error";
}) {
  const threadMap = yield* Ref.make(
    new Map((options.initialThreads ?? []).map((thread) => [thread.id, thread])),
  );
  const eventsQueue = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
  const posted: CapturedWebhook[] = [];
  let attemptCount = 0;

  const project: Project = {
    id: PROJECT_ID,
    title: "DAL Code",
    workspaceRoot: "/workspace/t3code",
    defaultModelSelection: null,
    scripts: [],
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    deletedAt: null,
  };

  const httpClient = HttpClient.make((request) => {
    attemptCount += 1;
    const rawBody =
      request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "{}";
    const parsed = JSON.parse(rawBody) as DiscordNotifications.DiscordWebhookPayload;
    const reply = options.respond?.(attemptCount) ?? new Response(null, { status: 204 });
    if (reply === "transport-error") {
      return Effect.fail(
        new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request }),
        }),
      );
    }
    if (reply.status >= 200 && reply.status < 300) {
      posted.push({ url: request.url, body: parsed });
    }
    return Effect.succeed(HttpClientResponse.fromWeb(request, reply));
  });

  const settingsLayer = ServerSettings.layerTest({
    environmentName: options.environmentName ?? "shockwave",
    discordNotifications: {
      enabled: true,
      webhookUrl: WEBHOOK_URL,
      delayMinutes: 5,
      onlyWhenNeeded: false,
      suppressWhenActive: false,
      ...options.discord,
    },
  });

  const source: DiscordNotifications.DiscordNotificationsSource = {
    threads: {
      getAgentAwarenessSnapshot: (threadId) =>
        Ref.get(threadMap).pipe(
          Effect.map((map) => ({
            threads:
              threadId === undefined
                ? [...map.values()]
                : (() => {
                    const found = map.get(threadId);
                    return found === undefined ? [] : [found];
                  })(),
          })),
        ),
      streamReactorEvents: () => Stream.fromQueue(eventsQueue),
    },
    projects: {
      getById: (id) => Effect.succeed(id === PROJECT_ID ? Option.some(project) : Option.none()),
      snapshot: Effect.succeed({ projects: [project], updatedAt: BASE_TIME }),
    },
  };

  const baseLayer = Layer.mergeAll(
    settingsLayer,
    Layer.succeed(ServerEnvironment.ServerEnvironmentIdentity, {
      getEnvironmentId: Effect.succeed(ENV_ID),
    }),
    Layer.succeed(HostProcess.Hostname, "test-host"),
    Layer.succeed(HttpClient.HttpClient, httpClient),
  );

  const { service, serverSettings } = yield* Effect.gen(function* () {
    const service = yield* DiscordNotifications.makeWithSource(source);
    const serverSettings = yield* ServerSettings.ServerSettingsService;
    return { service, serverSettings };
  }).pipe(Effect.provide(baseLayer));

  const setThread = (thread: AgentAwarenessThread) =>
    Ref.update(threadMap, (map) => new Map(map).set(thread.id, thread));
  const emit = (event: OrchestrationV2DomainEvent) =>
    Queue.offer(eventsQueue, event).pipe(
      Effect.andThen(Effect.yieldNow),
      Effect.andThen(Effect.yieldNow),
    );
  const flush = (duration: Duration.Input) =>
    TestClock.adjust(duration).pipe(
      Effect.andThen(Effect.yieldNow),
      Effect.andThen(Effect.yieldNow),
    );

  return {
    service,
    serverSettings,
    posted,
    setThread,
    emit,
    flush,
    getAttempts: () => attemptCount,
  };
});

describe("DiscordNotifications", () => {
  it.effect("sends a delayed embed after the configured grace period", () =>
    Effect.gen(function* () {
      const h = yield* makeHarness({});
      yield* h.service.start();
      yield* h.flush("100 millis");

      yield* h.setThread(
        makeThread({
          status: "completed",
          latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
        }),
      );
      yield* h.emit(makeEvent(THREAD_A, "run.updated"));

      yield* h.flush("4 minutes");
      assert.lengthOf(h.posted, 0);

      yield* h.flush("1 minute");
      assert.lengthOf(h.posted, 1);
      assert.equal(h.posted[0]?.url, WEBHOOK_URL);
      const embed = h.posted[0]?.body.embeds[0];
      assert.equal(embed?.title, "Thread completed");
      assert.equal(embed?.description, "Refactor notifications");
      assert.equal(embed?.color, 0x22c55e);
      assert.deepEqual(
        embed?.fields.map((field) => [field.name, field.value]),
        [
          ["Project", "DAL Code"],
          ["Machine", "shockwave"],
          ["Model", "gpt-5"],
        ],
      );
    }).pipe(Effect.scoped),
  );

  it.effect(
    "cancels completion notification when the thread is visited before the delay expires",
    () =>
      Effect.gen(function* () {
        const h = yield* makeHarness({});
        yield* h.service.start();
        yield* h.flush("100 millis");

        yield* h.setThread(
          makeThread({
            status: "completed",
            latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
            updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          }),
        );
        yield* h.emit(makeEvent(THREAD_A, "run.updated"));
        yield* h.flush("2 minutes");

        yield* h.setThread(
          makeThread({
            status: "completed",
            latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
            updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
            lastVisitedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          }),
        );
        yield* h.emit(
          makeEvent(THREAD_A, "thread.visit-recorded", { lastVisitedAt: COMPLETED_TIME }),
        );
        yield* h.flush("5 minutes");
        assert.lengthOf(h.posted, 0);
      }).pipe(Effect.scoped),
  );

  it.effect("sends approval prompts even when already visited, and cancels when resolved", () =>
    Effect.gen(function* () {
      const requestId = RuntimeRequestId.make("req-approval-1");
      const h = yield* makeHarness({});
      yield* h.service.start();
      yield* h.flush("100 millis");

      yield* h.setThread(
        makeThread({
          status: "running",
          lastVisitedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          pendingRuntimeRequest: {
            id: requestId,
            kind: "command",
            createdAt: DateTime.makeUnsafe(COMPLETED_TIME),
          },
        }),
      );
      yield* h.emit(
        makeEvent(THREAD_A, "runtime-request.updated", { status: "pending", kind: "command" }),
      );
      yield* h.flush("5 minutes");
      assert.lengthOf(h.posted, 1);
      assert.equal(h.posted[0]?.body.embeds[0]?.title, "Approval needed");

      const secondRequestId = RuntimeRequestId.make("req-approval-2");
      yield* h.setThread(
        makeThread({
          status: "running",
          lastVisitedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          pendingRuntimeRequest: {
            id: secondRequestId,
            kind: "command",
            createdAt: DateTime.makeUnsafe(COMPLETED_TIME),
          },
        }),
      );
      yield* h.emit(
        makeEvent(THREAD_A, "runtime-request.updated", { status: "pending", kind: "command" }),
      );
      yield* h.flush("2 minutes");

      yield* h.setThread(
        makeThread({
          status: "running",
          lastVisitedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          pendingRuntimeRequest: null,
        }),
      );
      yield* h.emit(
        makeEvent(THREAD_A, "runtime-request.updated", {
          status: "resolved",
          kind: "command",
          decision: "accept",
        }),
      );
      yield* h.flush("5 minutes");
      assert.lengthOf(h.posted, 1);
    }).pipe(Effect.scoped),
  );

  it.effect(
    "respects onlyWhenNeeded for completions while still notifying failures and approvals",
    () =>
      Effect.gen(function* () {
        const h = yield* makeHarness({ discord: { onlyWhenNeeded: true } });
        yield* h.service.start();
        yield* h.flush("100 millis");

        yield* h.setThread(
          makeThread({
            status: "completed",
            latestRunId: RunId.make("run-complete"),
            latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
            updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          }),
        );
        yield* h.emit(makeEvent(THREAD_A, "run.updated"));
        yield* h.flush("6 minutes");
        assert.lengthOf(h.posted, 0);

        yield* h.setThread(
          makeThread({
            status: "failed",
            latestRunId: RunId.make("run-failed"),
            latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
            updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          }),
        );
        yield* h.emit(makeEvent(THREAD_A, "run.updated"));
        yield* h.flush("5 minutes");
        assert.lengthOf(h.posted, 1);
        assert.equal(h.posted[0]?.body.embeds[0]?.title, "Thread failed");
      }).pipe(Effect.scoped),
  );

  it.effect(
    "suppressWhenActive cancels on real user reaction but ignores passive visit ticks",
    () =>
      Effect.gen(function* () {
        const h = yield* makeHarness({ discord: { suppressWhenActive: true } });
        yield* h.service.start();
        yield* h.flush("100 millis");

        yield* h.setThread(
          makeThread({
            status: "completed",
            latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
            updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          }),
        );
        yield* h.emit(makeEvent(THREAD_A, "run.updated"));
        yield* h.flush("1 minute");

        // Passive streaming watermark heartbeat without `opens` must not suppress.
        yield* h.emit(
          makeEvent(THREAD_B, "thread.visit-recorded", {
            lastVisitedAt: COMPLETED_TIME,
          }),
        );
        yield* h.flush("1 minute");

        // Real user message on another thread must suppress.
        yield* h.emit(
          makeEvent(THREAD_B, "message.updated", {
            id: MessageId.make("msg-1"),
            role: "user",
            createdBy: "user",
          }),
        );
        yield* h.flush("5 minutes");
        assert.lengthOf(h.posted, 0);
      }).pipe(Effect.scoped),
  );

  it.effect("suppressWhenActive lets passive visit ticks pass through to delivery", () =>
    Effect.gen(function* () {
      const h = yield* makeHarness({ discord: { suppressWhenActive: true } });
      yield* h.service.start();
      yield* h.flush("100 millis");

      yield* h.setThread(
        makeThread({
          status: "completed",
          latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
        }),
      );
      yield* h.emit(makeEvent(THREAD_A, "run.updated"));
      yield* h.flush("1 minute");
      yield* h.emit(
        makeEvent(THREAD_B, "thread.visit-recorded", {
          lastVisitedAt: COMPLETED_TIME,
        }),
      );
      yield* h.flush("5 minutes");
      assert.lengthOf(h.posted, 1);
    }).pipe(Effect.scoped),
  );

  it.effect("suppressWhenActive=false still sends after user reacts to another thread", () =>
    Effect.gen(function* () {
      const h = yield* makeHarness({ discord: { suppressWhenActive: false } });
      yield* h.service.start();
      yield* h.flush("100 millis");

      yield* h.setThread(
        makeThread({
          status: "completed",
          latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
        }),
      );
      yield* h.emit(makeEvent(THREAD_A, "run.updated"));
      yield* h.flush("1 minute");
      yield* h.emit(
        makeEvent(THREAD_B, "thread.visit-recorded", {
          lastVisitedAt: COMPLETED_TIME,
          opens: {
            count: 1,
            openedAt: DateTime.toEpochMillis(DateTime.makeUnsafe(COMPLETED_TIME)),
          },
        }),
      );
      yield* h.flush("5 minutes");
      assert.lengthOf(h.posted, 1);
    }).pipe(Effect.scoped),
  );

  it.effect("seeds pre-existing threads at startup so they never fire after restart", () =>
    Effect.gen(function* () {
      const existing = makeThread({
        status: "completed",
        latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
        updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
      });
      const h = yield* makeHarness({ initialThreads: [existing] });
      yield* h.service.start();
      yield* h.flush("100 millis");

      yield* h.emit(makeEvent(THREAD_A, "run.updated"));
      yield* h.flush("10 minutes");
      assert.lengthOf(h.posted, 0);
    }).pipe(Effect.scoped),
  );

  it.effect("cancels pending notifications when disabled mid-wait", () =>
    Effect.gen(function* () {
      const h = yield* makeHarness({});
      yield* h.service.start();
      yield* h.flush("100 millis");

      yield* h.setThread(
        makeThread({
          status: "completed",
          latestRunCompletedAt: DateTime.makeUnsafe(COMPLETED_TIME),
          updatedAt: DateTime.makeUnsafe(COMPLETED_TIME),
        }),
      );
      yield* h.emit(makeEvent(THREAD_A, "run.updated"));
      yield* h.flush("2 minutes");

      yield* h.serverSettings.updateSettings({
        discordNotifications: { enabled: false },
      });
      yield* h.flush("5 minutes");
      assert.lengthOf(h.posted, 0);
    }).pipe(Effect.scoped),
  );
});

describe("DiscordWebhookTest", () => {
  const runTest = (
    webhookUrl: string,
    respond?: (attempt: number) => Response | "transport-error",
  ) =>
    Effect.gen(function* () {
      const service = yield* DiscordNotifications.DiscordWebhookTest;
      return yield* service.testWebhook;
    }).pipe(
      Effect.provide(
        DiscordNotifications.layerWebhookTest.pipe(
          Layer.provide(
            Layer.mergeAll(
              ServerSettings.layerTest({
                environmentName: "shockwave",
                discordNotifications: { webhookUrl },
              }),
              Layer.succeed(HostProcess.Hostname, "test-host"),
              Layer.succeed(
                HttpClient.HttpClient,
                HttpClient.make((request) => {
                  const reply = respond?.(1) ?? new Response(null, { status: 204 });
                  if (reply === "transport-error") {
                    return Effect.fail(
                      new HttpClientError.HttpClientError({
                        reason: new HttpClientError.TransportError({ request }),
                      }),
                    );
                  }
                  return Effect.succeed(HttpClientResponse.fromWeb(request, reply));
                }),
              ),
            ),
          ),
        ),
      ),
    );

  it.effect("reports NotConfigured, InvalidUrl, Sent, Rejected, rate limit, and Unreachable", () =>
    Effect.gen(function* () {
      assert.deepEqual(yield* runTest(""), { _tag: "NotConfigured" });
      assert.deepEqual(yield* runTest("https://example.com/hook"), { _tag: "InvalidUrl" });
      assert.deepEqual(yield* runTest(WEBHOOK_URL, () => new Response(null, { status: 204 })), {
        _tag: "Sent",
      });
      assert.deepEqual(yield* runTest(WEBHOOK_URL, () => new Response(null, { status: 500 })), {
        _tag: "Rejected",
        status: 500,
        rateLimited: false,
      });
      assert.deepEqual(yield* runTest(WEBHOOK_URL, () => new Response(null, { status: 429 })), {
        _tag: "Rejected",
        status: 429,
        rateLimited: true,
      });
      assert.deepEqual(yield* runTest(WEBHOOK_URL, () => "transport-error"), {
        _tag: "Unreachable",
        timedOut: false,
      });
    }),
  );

  it.effect("postDiscordWebhook retries once on 429 when retryOnRateLimit is enabled", () =>
    Effect.gen(function* () {
      let calls = 0;
      const client = HttpClient.make((request) => {
        calls += 1;
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(
              null,
              calls === 1 ? { status: 429, headers: { "retry-after": "1" } } : { status: 204 },
            ),
          ),
        );
      });
      const fiber = yield* Effect.forkChild(
        DiscordNotifications.postDiscordWebhook(
          client,
          WEBHOOK_URL,
          { username: "DAL Code", embeds: [] },
          { retryOnRateLimit: true },
        ),
      );
      yield* Effect.yieldNow;
      yield* TestClock.adjust("1 second");
      const result = yield* Fiber.join(fiber);
      assert.deepEqual(result, { _tag: "Sent" });
      assert.equal(calls, 2);
    }).pipe(Effect.scoped),
  );
});
