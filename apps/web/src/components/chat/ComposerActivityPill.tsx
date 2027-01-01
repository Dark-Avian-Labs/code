import {
  FULL_ACCESS_OVERRIDE_QUESTION,
  fullAccessOverrideExplanation,
  PUSH_HOOKS_APPROVAL_LABEL,
  PUSH_HOOKS_APPROVAL_QUESTION,
} from "@t3tools/client-runtime/state/thread-requests";
import type { SecretRequestItem } from "@t3tools/client-runtime/secret-request";
import type { PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import type { EnvironmentId, RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ProviderApprovalDecision } from "@t3tools/contracts/providerPolicy";
import { T, useGT, useMessages } from "gt-react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  HelpCircleIcon,
  KeyRoundIcon,
  ShieldIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import type { PendingApproval, PendingUserInput } from "../../session-logic";
import { tickTextContent } from "~/lib/tickTextContent";
import { cn } from "~/lib/utils";
import { Button, InlineButton } from "../ui/button";
import { NotchedSurface } from "../ui/notched-surface";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { FileLinkOpenerContext } from "../files/fileLinkOpener";
import { openFileLinkFromChat } from "../files/FilePreviewDialog";
import { ApprovalText } from "./ApprovalText";
import { resolveComposerActivityPill } from "./composerActivityPill.logic";
import { ComposerPendingApprovalActions } from "./ComposerPendingApprovalActions";
import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";
import { PushHooksApprovalDetails } from "./PushHooksApprovalDetails";
import { PendingSecretRequestForm } from "./SecretRequestCard";
import { APPROVAL_PRESENTATION } from "./TimelinePendingApprovalRow";
import { formatWorkingTimerNow } from "./TimelineWorkGroupRows.logic";

function WorkingElapsedTimer({
  createdAt,
  environmentId,
}: {
  readonly createdAt: string;
  readonly environmentId: EnvironmentId;
}) {
  const m = useMessages();
  return (
    <span
      ref={tickTextContent(() => formatWorkingTimerNow(createdAt, environmentId, m), true)}
      className="text-muted-foreground tabular-nums"
    />
  );
}

const PILL_SURFACE_CLASS =
  "border border-border/80 bg-card/95 shadow-sm backdrop-blur-md dark:bg-popover/95 dark:shadow-none";

export function ComposerActivityPill(props: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | null;
  readonly canOperateThread: boolean;
  readonly pendingUserInputs: PendingUserInput[];
  readonly pendingApprovals: ReadonlyArray<PendingApproval>;
  readonly heldApprovalRequestIds: ReadonlySet<string>;
  readonly pendingSecretRequests: ReadonlyArray<SecretRequestItem>;
  readonly respondingRequestIds: RuntimeRequestId[];
  readonly activePendingIsResponding: boolean;
  readonly activePendingDraftAnswers: Record<string, PendingUserInputDraftAnswer>;
  readonly activePendingQuestionIndex: number;
  readonly onSelectActivePendingUserInputOption: (
    questionId: string,
    optionValue: string,
  ) => boolean;
  readonly onAdvanceActivePendingUserInput: () => void;
  readonly onDismissActivePendingUserInput: (requestId: RuntimeRequestId) => void;
  readonly onRespondToApproval?:
    | ((requestId: RuntimeRequestId, decision: ProviderApprovalDecision) => Promise<unknown>)
    | undefined;
  readonly isWorking: boolean;
  readonly activeWorkStartedAt: string | null;
  readonly isPreparingWorktree: boolean;
  readonly isCompacting: boolean;
  readonly providerStartingLabel: string | null;
}) {
  const gt = useGT();
  const m = useMessages();
  const [collapsedRequestId, setCollapsedRequestId] = useState<string | null>(null);

  const state = resolveComposerActivityPill({
    pendingUserInputs: props.pendingUserInputs,
    pendingApprovals: props.pendingApprovals,
    heldApprovalRequestIds: props.heldApprovalRequestIds,
    pendingSecretRequests: props.pendingSecretRequests,
    isWorking: props.isWorking,
    isPreparingWorktree: props.isPreparingWorktree,
    isCompacting: props.isCompacting,
    providerStartingLabel: props.providerStartingLabel,
  });

  if (state === null) return null;

  if (state.kind === "working") {
    const label = props.isPreparingWorktree
      ? gt`Setting up worktree`
      : props.isCompacting
        ? gt`Compacting`
        : (props.providerStartingLabel ?? gt`Working`);
    return (
      <div
        data-activity="frame"
        data-expanded="false"
        className="pointer-events-none mx-auto mb-2 flex w-full justify-center"
      >
        <div
          role="status"
          className={cn(
            "pointer-events-auto inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs",
            PILL_SURFACE_CLASS,
          )}
        >
          <Spinner size="xs" tone="muted" aria-hidden />
          <span className="font-medium text-foreground">{label}</span>
          {props.activeWorkStartedAt ? (
            <WorkingElapsedTimer
              createdAt={props.activeWorkStartedAt}
              environmentId={props.environmentId}
            />
          ) : null}
        </div>
      </div>
    );
  }

  const isCollapsed = collapsedRequestId === state.requestId;
  const isExpanded = !isCollapsed;

  const toggleExpanded = () => {
    setCollapsedRequestId((current) => (current === state.requestId ? null : state.requestId));
  };

  let icon: ReactNode;
  let title: string;
  let countLabel: string | null = null;
  let expandedCard: ReactNode = null;

  if (state.kind === "approval") {
    const { approval } = state;
    const presentation = APPROVAL_PRESENTATION[approval.requestKind];
    const label = approval.pushHooks ? PUSH_HOOKS_APPROVAL_LABEL : presentation.label;
    const canRespond = approval.responseCapability === "live";
    icon = <ShieldIcon aria-hidden className="size-3.5 shrink-0 text-warning" />;
    title = m(label);
    if (state.totalInteractiveCount > 1) {
      countLabel = `1/${state.totalInteractiveCount}`;
    }
    if (isExpanded) {
      expandedCard = (
        <NotchedSurface
          tone="warning"
          icon={<ShieldIcon aria-hidden className="size-4.5 shrink-0" />}
          onIconClick={toggleExpanded}
          iconLabel={gt`Hide`}
          className="pointer-events-auto w-full max-w-[30rem]"
          footer={
            <>
              <Button
                type="button"
                size="xs"
                variant="ghost-muted"
                className="me-auto"
                onClick={toggleExpanded}
              >
                <ChevronDownIcon aria-hidden className="size-3.5" />
                {countLabel ? <span className="tabular-nums">{countLabel}</span> : null}
                <span className="sr-only">{gt`Hide`}</span>
              </Button>
              {canRespond ? (
                props.onRespondToApproval ? (
                  <ComposerPendingApprovalActions
                    environmentId={props.environmentId}
                    requestId={approval.requestId}
                    disabled={!props.canOperateThread}
                    isResponding={props.respondingRequestIds.includes(approval.requestId)}
                    canRespond={canRespond}
                    layout="notched"
                    options={approval.options}
                    onRespondToApproval={props.onRespondToApproval}
                  />
                ) : null
              ) : (
                <p className="text-xs text-warning-foreground">
                  <T>Provider process is gone. Interrupt or restart the run to respond.</T>
                </p>
              )}
            </>
          }
        >
          <div
            role="group"
            aria-label={m(label)}
            data-activity="details"
            data-v2-item-type="approval_request"
            className="max-h-56 overflow-y-auto overscroll-contain px-4 pt-3.5 pb-3.5 text-xs"
          >
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 text-sm font-semibold text-foreground">{m(label)}</span>
                {countLabel ? (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {countLabel}
                  </span>
                ) : null}
              </div>
              {approval.appName || approval.fullAccessOverride ? (
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  {approval.appName ? (
                    <span className="min-w-0 truncate text-muted-foreground">
                      {approval.appName}
                    </span>
                  ) : (
                    <span />
                  )}
                  {approval.fullAccessOverride ? (
                    <Popover>
                      <PopoverTrigger openOnHover render={<InlineButton tone="muted" />}>
                        {m(FULL_ACCESS_OVERRIDE_QUESTION)}
                      </PopoverTrigger>
                      <PopoverPopup
                        aria-label={m(FULL_ACCESS_OVERRIDE_QUESTION)}
                        tooltipStyle
                        side="top"
                        className="max-w-[min(22rem,calc(100vw-2rem))] whitespace-normal"
                      >
                        {fullAccessOverrideExplanation(approval.fullAccessOverride, m)}
                      </PopoverPopup>
                    </Popover>
                  ) : null}
                </div>
              ) : null}
              {approval.pushHooks ? (
                <>
                  <span className="block min-w-0 text-foreground select-text! wrap-anywhere">
                    {m(PUSH_HOOKS_APPROVAL_QUESTION)}
                  </span>
                  <PushHooksApprovalDetails pushHooks={approval.pushHooks} />
                </>
              ) : (
                <ApprovalText
                  text={approval.detail || m(presentation.label)}
                  label={m(presentation.detailLabel)}
                  {...(approval.requestKind === "command"
                    ? {}
                    : { className: "font-sans text-muted-foreground" })}
                />
              )}
              {approval.reason ? (
                <p className="text-muted-foreground select-text wrap-anywhere">{approval.reason}</p>
              ) : null}
            </div>
          </div>
        </NotchedSurface>
      );
    }
  } else if (state.kind === "secret") {
    const { item } = state;
    icon = <KeyRoundIcon aria-hidden className="size-3.5 shrink-0 text-warning" />;
    title = item.label;
    if (state.totalInteractiveCount > 1) {
      countLabel = `1/${state.totalInteractiveCount}`;
    }
    // Keep the secret form mounted while collapsed so unsent input survives toggling.
    expandedCard = (
      <div
        hidden={isCollapsed}
        data-activity="details"
        className="pointer-events-auto w-full max-w-[30rem]"
      >
        <PendingSecretRequestForm
          embedded
          environmentId={props.environmentId}
          item={item}
          onCollapse={toggleExpanded}
          countLabel={countLabel}
        />
      </div>
    );
  } else {
    const { prompt } = state;
    const activeQuestion =
      prompt.questions[props.activePendingQuestionIndex] ?? prompt.questions[0];
    icon = <HelpCircleIcon aria-hidden className="size-3.5 shrink-0 text-info" />;
    title = activeQuestion?.header || gt`Question`;
    if (prompt.questions.length > 1) {
      countLabel = `${props.activePendingQuestionIndex + 1}/${prompt.questions.length}`;
    } else if (state.totalInteractiveCount > 1) {
      countLabel = `1/${state.totalInteractiveCount}`;
    }
    const isResponding = props.respondingRequestIds.includes(prompt.requestId);
    if (isExpanded) {
      expandedCard = (
        <NotchedSurface
          tone="info"
          icon={<HelpCircleIcon aria-hidden className="size-4.5 shrink-0" />}
          onIconClick={toggleExpanded}
          iconLabel={gt`Hide`}
          className="pointer-events-auto w-full max-w-[36rem]"
          footer={
            <>
              {prompt.dismissible ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={gt`Dismiss question without answering`}
                  disabled={isResponding}
                  data-pending-user-input-dismiss
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    props.onDismissActivePendingUserInput(prompt.requestId);
                  }}
                >
                  {gt`Dismiss`}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="ghost-muted"
                data-pending-user-input-toggle="expanded"
                onClick={toggleExpanded}
              >
                <ChevronDownIcon aria-hidden className="size-3.5" />
                {gt`Hide`}
              </Button>
            </>
          }
        >
          <div data-activity="question" className="max-h-72 overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-0.5">
              <span className="min-w-0 truncate text-sm font-semibold text-foreground">
                {title}
              </span>
              {countLabel ? (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {countLabel}
                </span>
              ) : null}
            </div>
            <FileLinkOpenerContext value={openFileLinkFromChat}>
              <ComposerPendingUserInputPanel
                embeddedInActivityPill
                collapsed={isCollapsed}
                pendingUserInputs={props.pendingUserInputs}
                cwd={props.cwd ?? undefined}
                threadRef={props.threadRef}
                disabled={!props.canOperateThread}
                respondingRequestIds={
                  props.activePendingIsResponding
                    ? [...props.respondingRequestIds, prompt.requestId]
                    : props.respondingRequestIds
                }
                answers={props.activePendingDraftAnswers}
                questionIndex={props.activePendingQuestionIndex}
                onToggleOption={props.onSelectActivePendingUserInputOption}
                onAdvance={props.onAdvanceActivePendingUserInput}
                onDismiss={props.onDismissActivePendingUserInput}
              />
            </FileLinkOpenerContext>
          </div>
        </NotchedSurface>
      );
    }
  }

  return (
    <div
      data-activity="frame"
      data-expanded={isExpanded ? "true" : "false"}
      className="pointer-events-none mx-auto mb-2 flex w-full justify-center"
    >
      {isCollapsed ? (
        <button
          type="button"
          onClick={toggleExpanded}
          data-pending-user-input-toggle={state.kind === "question" ? "collapsed" : undefined}
          className={cn(
            "pointer-events-auto inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            PILL_SURFACE_CLASS,
          )}
        >
          {icon}
          <span className="truncate">{title}</span>
          {countLabel ? (
            <span className="text-muted-foreground tabular-nums">{countLabel}</span>
          ) : null}
          <ChevronUpIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      ) : null}
      {expandedCard}
    </div>
  );
}
