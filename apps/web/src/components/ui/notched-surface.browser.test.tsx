import {
  EnvironmentId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { SecretRequestItem } from "@t3tools/client-runtime/secret-request";
import * as DateTime from "effect/DateTime";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import type { PendingApproval, PendingUserInput } from "../../session-logic";
import { ComposerActivityPill } from "../chat/ComposerActivityPill";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "./alert-dialog";
import { Button } from "./button";

const ENVIRONMENT_ID = EnvironmentId.make("env-notched");
const THREAD_ID = ThreadId.make("thread-notched");
const THREAD_REF = { environmentId: ENVIRONMENT_ID, threadId: THREAD_ID };
const CREATED_AT = "2026-10-31T00:00:00.000Z";

function makeQuestion(): PendingUserInput {
  return {
    requestId: RuntimeRequestId.make("q-notched"),
    createdAt: CREATED_AT,
    dismissible: true,
    responseCapability: "live",
    questions: [
      {
        id: "ship",
        header: "Rollout",
        question: "How should this ship?",
        options: [{ label: "Incremental", description: "One module at a time" }],
        multiSelect: false,
      },
    ],
  };
}

function makeApproval(): PendingApproval {
  return {
    requestId: RuntimeRequestId.make("a-notched"),
    requestKind: "command",
    createdAt: CREATED_AT,
    responseCapability: "live",
    detail: "rm -rf dist",
  };
}

function makeSecret(): SecretRequestItem {
  const at = DateTime.makeUnsafe(CREATED_AT);
  return {
    id: TurnItemId.make("s-notched"),
    threadId: THREAD_ID,
    runId: RunId.make("run-notched"),
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 0,
    status: "running",
    title: null,
    startedAt: at,
    completedAt: null,
    updatedAt: at,
    type: "secret_request",
    label: "DEPLOY_TOKEN",
    reason: "Needed to deploy.",
    secretStatus: "pending",
  };
}

describe("notched surface", () => {
  it("renders destructive AlertDialog with two-piece SVG, aligned icon axis, and clear footer buttons", async () => {
    await using _screen = await render(
      <AlertDialog open onOpenChange={() => {}}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete 3 invoices?</AlertDialogTitle>
            <AlertDialogDescription>
              They are removed for everyone. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>Keep them</AlertDialogClose>
            <Button variant="destructive">Delete</Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>,
      { router: false },
    );

    await expect.element(page.getByText("Delete 3 invoices?")).toBeVisible();
    await vi.waitFor(() => {
      const popup = document.querySelector<HTMLElement>('[data-slot="alert-dialog-popup"]');
      const backdrop = popup?.querySelector<HTMLElement>('[data-slot="notched-backdrop"]');
      const mainPath = popup?.querySelector<SVGPathElement>('[data-notched-part="main"]');
      const iconPath = popup?.querySelector<SVGPathElement>('[data-notched-part="icon"]');
      const iconSlot = popup?.querySelector<HTMLElement>("[data-notched-icon-slot]");
      const iconSvg = iconSlot?.querySelector<SVGElement>("svg");
      const title = popup?.querySelector<HTMLElement>('[data-slot="alert-dialog-title"]');
      const keepBtn = page.getByRole("button", { name: "Keep them" }).element();
      const deleteBtn = page.getByRole("button", { name: "Delete" }).element();

      expect(popup).not.toBeNull();
      expect(backdrop?.getAttribute("data-tone")).toBe("destructive");
      expect(mainPath?.getAttribute("d")).toBeTruthy();
      expect(iconPath?.getAttribute("d")).toBeTruthy();
      expect(iconSvg).not.toBeNull();
      expect(title).not.toBeNull();

      const iconSlotRect = iconSlot!.getBoundingClientRect();
      const iconRect = iconSvg!.getBoundingClientRect();
      const titleRect = title!.getBoundingClientRect();
      const keepRect = keepBtn.getBoundingClientRect();
      const deleteRect = deleteBtn.getBoundingClientRect();

      expect(Math.abs(titleRect.left - iconRect.left)).toBeLessThanOrEqual(2);
      expect(keepRect.left).toBeGreaterThanOrEqual(iconSlotRect.right);
      expect(deleteRect.left).toBeGreaterThan(keepRect.left);
    });
  });

  it("renders docked question box with notched SVG, aligned axis, collapse/expand, and dismiss", async () => {
    const onDismiss = vi.fn();
    await using _screen = await render(
      <ComposerActivityPill
        environmentId={ENVIRONMENT_ID}
        threadRef={THREAD_REF}
        cwd={null}
        canOperateThread
        pendingUserInputs={[makeQuestion()]}
        pendingApprovals={[]}
        heldApprovalRequestIds={new Set()}
        pendingSecretRequests={[]}
        respondingRequestIds={[]}
        activePendingIsResponding={false}
        activePendingDraftAnswers={{}}
        activePendingQuestionIndex={0}
        onSelectActivePendingUserInputOption={() => true}
        onAdvanceActivePendingUserInput={() => {}}
        onDismissActivePendingUserInput={onDismiss}
        isWorking={false}
        activeWorkStartedAt={null}
        isPreparingWorktree={false}
        isCompacting={false}
        providerStartingLabel={null}
      />,
    );

    await expect.element(page.getByText("Rollout")).toBeVisible();
    await vi.waitFor(() => {
      const surface = document.querySelector<HTMLElement>('[data-slot="notched-surface"]');
      expect(surface?.querySelector('[data-slot="notched-svg"]')).not.toBeNull();

      const iconSvg = surface?.querySelector<SVGElement>("[data-notched-icon-slot] svg");
      const header = page.getByText("Rollout").element();
      expect(iconSvg).not.toBeNull();
      expect(
        Math.abs(header.getBoundingClientRect().left - iconSvg!.getBoundingClientRect().left),
      ).toBeLessThanOrEqual(2);
    });

    await userEvent.click(page.getByRole("button", { name: "Dismiss question without answering" }));
    expect(onDismiss).toHaveBeenCalledWith(RuntimeRequestId.make("q-notched"));

    await userEvent.click(
      document.querySelector<HTMLButtonElement>('[data-pending-user-input-toggle="expanded"]')!,
    );
    const collapsedPill = page.getByRole("button", { name: /Rollout/ });
    await expect.element(collapsedPill).toBeVisible();
    expect(collapsedPill.element().getAttribute("data-pending-user-input-toggle")).toBe(
      "collapsed",
    );
    await userEvent.click(collapsedPill);
    await expect.element(page.getByText("How should this ship?")).toBeVisible();
  });

  it("renders docked approval card with notched SVG", async () => {
    await using _screen = await render(
      <ComposerActivityPill
        environmentId={ENVIRONMENT_ID}
        threadRef={THREAD_REF}
        cwd={null}
        canOperateThread
        pendingUserInputs={[]}
        pendingApprovals={[makeApproval()]}
        heldApprovalRequestIds={new Set()}
        pendingSecretRequests={[]}
        respondingRequestIds={[]}
        activePendingIsResponding={false}
        activePendingDraftAnswers={{}}
        activePendingQuestionIndex={0}
        onSelectActivePendingUserInputOption={() => true}
        onAdvanceActivePendingUserInput={() => {}}
        onDismissActivePendingUserInput={() => {}}
        onRespondToApproval={async () => {}}
        isWorking={false}
        activeWorkStartedAt={null}
        isPreparingWorktree={false}
        isCompacting={false}
        providerStartingLabel={null}
      />,
      { router: false },
    );

    await expect.element(page.getByText("Command approval")).toBeVisible();
    await vi.waitFor(() => {
      const surface = document.querySelector<HTMLElement>('[data-slot="notched-surface"]');
      expect(surface?.querySelector('[data-slot="notched-svg"]')).not.toBeNull();
      expect(
        surface?.querySelector('[data-slot="notched-backdrop"]')?.getAttribute("data-tone"),
      ).toBe("warning");
    });
  });

  it("preserves secret input across collapse/expand and restores SVG dimensions", async () => {
    await using _screen = await render(
      <ComposerActivityPill
        environmentId={ENVIRONMENT_ID}
        threadRef={THREAD_REF}
        cwd={null}
        canOperateThread
        pendingUserInputs={[]}
        pendingApprovals={[]}
        heldApprovalRequestIds={new Set()}
        pendingSecretRequests={[makeSecret()]}
        respondingRequestIds={[]}
        activePendingIsResponding={false}
        activePendingDraftAnswers={{}}
        activePendingQuestionIndex={0}
        onSelectActivePendingUserInputOption={() => true}
        onAdvanceActivePendingUserInput={() => {}}
        onDismissActivePendingUserInput={() => {}}
        isWorking={false}
        activeWorkStartedAt={null}
        isPreparingWorktree={false}
        isCompacting={false}
        providerStartingLabel={null}
      />,
      { router: false },
    );

    const input = document.querySelector<HTMLInputElement>('input[type="password"]');
    expect(input).not.toBeNull();
    await userEvent.type(input!, "super-secret-value");
    expect(input!.value).toBe("super-secret-value");

    await userEvent.click(page.getByRole("button", { name: "Hide" }).first());
    const collapsedPill = page.getByRole("button", { name: /DEPLOY_TOKEN/ });
    await expect.element(collapsedPill).toBeVisible();

    await userEvent.click(collapsedPill);
    await expect.element(page.getByText("Needed to deploy.")).toBeVisible();
    expect(input!.value).toBe("super-secret-value");

    await vi.waitFor(() => {
      const svg = document.querySelector<SVGSVGElement>('[data-slot="notched-svg"]');
      expect(Number(svg?.getAttribute("width"))).toBeGreaterThan(160);
      expect(Number(svg?.getAttribute("height"))).toBeGreaterThan(80);
    });
  });
});
