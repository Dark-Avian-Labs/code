import { useAtomValue } from "@effect/atom-react";
import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { DiscordWebhookTestResult } from "@t3tools/contracts/server";
import { isValidDiscordWebhookUrl } from "@t3tools/contracts/settings";
import { msg, part, plural, T, useGT, useMessages, type Msg } from "gt-react";
import { useState } from "react";

import { useEnvironments, type EnvironmentPresentation } from "../../state/environments";
import { localEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { SecretInput } from "./SecretInput";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import { settingsScopeEnvironmentLabel } from "./settingsScopeAxis";
import { useSearchableSetting } from "./settingsSearch";

const DELAY_PRESETS = [
  { value: 0, label: msg("Immediately") },
  { value: 1, label: msg("1 minute") },
  { value: 2, label: msg("2 minutes") },
  { value: 5, label: msg("5 minutes") },
  { value: 10, label: msg("10 minutes") },
  { value: 15, label: msg("15 minutes") },
  { value: 30, label: msg("30 minutes") },
] as const satisfies ReadonlyArray<{ readonly value: number; readonly label: string | Msg }>;

type TestFeedback =
  | { readonly tone: "success"; readonly text: string }
  | { readonly tone: "error"; readonly text: string };

export function DiscordNotificationSettings() {
  const gt = useGT();
  const { environments } = useEnvironments();
  const localEnvironmentId = useAtomValue(localEnvironmentIdAtom);
  const [selectedEnvironmentId, setSelectedEnvironmentId] = useState<EnvironmentId | null>(null);

  const connectedEnvironments = environments.filter(
    (entry) => entry.connection.phase === "connected" && entry.serverConfig !== null,
  );
  const selected =
    connectedEnvironments.find((entry) => entry.environmentId === selectedEnvironmentId) ??
    connectedEnvironments.find((entry) => entry.environmentId === localEnvironmentId) ??
    connectedEnvironments[0] ??
    null;

  if (selected === null) {
    return (
      <SettingsSection id="discord-notifications-section" title={gt`Discord notifications`}>
        <p className="px-4 py-3 text-xs text-muted-foreground sm:px-5">
          <T>Connect to an environment to configure Discord webhook notifications.</T>
        </p>
      </SettingsSection>
    );
  }

  if (selected.serverConfig?.environment.capabilities.discordNotifications !== true) {
    return (
      <SettingsSection id="discord-notifications-section" title={gt`Discord notifications`}>
        <p className="px-4 py-3 text-xs text-muted-foreground sm:px-5">
          <T>Update this environment to enable Discord webhook notifications.</T>
        </p>
      </SettingsSection>
    );
  }

  return (
    <DiscordNotificationSettingsForm
      key={selected.environmentId}
      environment={selected}
      environments={connectedEnvironments}
      onSelectEnvironment={setSelectedEnvironmentId}
    />
  );
}

function DiscordNotificationSettingsForm({
  environment,
  environments,
  onSelectEnvironment,
}: {
  readonly environment: EnvironmentPresentation;
  readonly environments: ReadonlyArray<EnvironmentPresentation>;
  readonly onSelectEnvironment: (environmentId: EnvironmentId) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const setting = useSearchableSetting();
  const canEdit = useEnvironmentScope(environment.environmentId, AuthSettingsWriteScope);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: true });
  const testWebhook = useAtomCommand(serverEnvironment.testDiscordWebhook, {
    reportFailure: false,
  });

  const discord = environment.serverConfig!.settings.discordNotifications;
  const hasSavedWebhook = discord.webhookUrl.trim().length > 0;
  const [draftUrl, setDraftUrl] = useState("");
  const [savingUrl, setSavingUrl] = useState(false);
  const [testing, setTesting] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<TestFeedback | null>(null);

  const patchDiscord = (
    patch: Partial<{
      enabled: boolean;
      webhookUrl: string;
      delayMinutes: number;
      onlyWhenNeeded: boolean;
      suppressWhenActive: boolean;
    }>,
  ) =>
    updateSettings({
      environmentId: environment.environmentId,
      input: { patch: { discordNotifications: patch } },
    });

  const describeTestResult = (result: DiscordWebhookTestResult): TestFeedback => {
    switch (result._tag) {
      case "Sent":
        return { tone: "success", text: gt`Test notification sent to Discord.` };
      case "NotConfigured":
        return { tone: "error", text: gt`Save a Discord webhook URL first.` };
      case "InvalidUrl":
        return {
          tone: "error",
          text: gt`The saved webhook URL is not a valid Discord webhook URL.`,
        };
      case "Rejected":
        return {
          tone: "error",
          text: result.rateLimited
            ? gt`Discord rate-limited the request. Try again in a moment.`
            : gt`Discord rejected the webhook (HTTP ${{ status: result.status }}).`,
        };
      case "Unreachable":
        return {
          tone: "error",
          text: result.timedOut
            ? gt`Timed out connecting to Discord.`
            : gt`Could not reach Discord.`,
        };
    }
  };

  const saveDraftUrl = async (): Promise<boolean> => {
    const trimmed = draftUrl.trim();
    if (!trimmed) return false;
    if (!isValidDiscordWebhookUrl(trimmed)) {
      setUrlError(
        gt`Enter an HTTPS Discord webhook URL (for example https://discord.com/api/webhooks/...).`,
      );
      return false;
    }
    setUrlError(null);
    setFeedback(null);
    setSavingUrl(true);
    const result = await patchDiscord({ webhookUrl: trimmed });
    setSavingUrl(false);
    if (result._tag === "Success") {
      setDraftUrl("");
      setFeedback({ tone: "success", text: gt`Webhook URL saved.` });
      return true;
    }
    return false;
  };

  const clearSavedUrl = async () => {
    setUrlError(null);
    setFeedback(null);
    setSavingUrl(true);
    const result = await patchDiscord({ webhookUrl: "" });
    setSavingUrl(false);
    if (result._tag === "Success") {
      setDraftUrl("");
      setFeedback({ tone: "success", text: gt`Webhook URL removed.` });
    }
  };

  const handleTest = async () => {
    if (testing || savingUrl) return;
    setFeedback(null);
    setUrlError(null);
    if (draftUrl.trim().length > 0) {
      const saved = await saveDraftUrl();
      if (!saved) return;
    } else if (!hasSavedWebhook) {
      setFeedback({ tone: "error", text: gt`Save a Discord webhook URL first.` });
      return;
    }
    setTesting(true);
    const result = await testWebhook({ environmentId: environment.environmentId, input: {} });
    setTesting(false);
    if (result._tag === "Success") {
      setFeedback(describeTestResult(result.value));
    } else {
      setFeedback({ tone: "error", text: gt`Could not send the test notification.` });
    }
  };

  const matchingPreset = DELAY_PRESETS.find((preset) => preset.value === discord.delayMinutes);
  const delayLabel = matchingPreset
    ? m(matchingPreset.label)
    : gt`${plural(
        { count: discord.delayMinutes },
        {
          one: part`${{ count: discord.delayMinutes }} minute`,
          other: part`${{ count: discord.delayMinutes }} minutes`,
        },
      )}`;

  const controlsDisabled = !canEdit || !discord.enabled;
  const hasDraft = draftUrl.trim().length > 0;

  return (
    <SettingsSection id="discord-notifications-section" title={gt`Discord notifications`}>
      {environments.length > 1 ? (
        <SettingsRow
          id="discord-notifications-machine"
          title={gt`Machine`}
          description={<T>Choose which environment sends Discord webhook notifications.</T>}
          control={
            <Select
              value={environment.environmentId}
              onValueChange={(value) => {
                if (typeof value === "string") onSelectEnvironment(value as EnvironmentId);
              }}
            >
              <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={gt`Machine`}>
                <SelectValue>
                  {settingsScopeEnvironmentLabel(environment, environments)}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {environments.map((entry) => (
                  <SelectItem key={entry.environmentId} hideIndicator value={entry.environmentId}>
                    {settingsScopeEnvironmentLabel(entry, environments)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
      ) : null}

      <SettingsRow
        {...setting("discord-notifications")}
        description={
          canEdit ? (
            <T>
              Send a Discord webhook message when a thread stays unattended after finishing,
              failing, or asking for approval or input.
            </T>
          ) : (
            <T>This connection lacks permission to change settings on this environment.</T>
          )
        }
        control={
          <Switch
            checked={discord.enabled}
            disabled={!canEdit}
            onCheckedChange={(checked) => void patchDiscord({ enabled: checked })}
            aria-label={gt`Enable Discord notifications`}
          />
        }
      />

      <SettingsRow
        {...setting("discord-webhook-url")}
        description={
          <div className="grid gap-1">
            <span>
              <T>Stored as a secret on this environment and never returned to clients.</T>
            </span>
            {urlError ? <span className="text-destructive-foreground">{urlError}</span> : null}
            {feedback ? (
              <span
                className={
                  feedback.tone === "success"
                    ? "text-success-foreground"
                    : "text-destructive-foreground"
                }
              >
                {feedback.text}
              </span>
            ) : null}
          </div>
        }
        control={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <SecretInput
              id="discord-webhook-url-input"
              size="sm"
              className="w-full sm:w-64"
              configured={hasSavedWebhook}
              value={draftUrl}
              disabled={!canEdit || savingUrl || testing}
              placeholder={gt`https://discord.com/api/webhooks/...`}
              aria-label={gt`Discord webhook URL`}
              onChange={(event) => {
                setDraftUrl(event.target.value);
                setUrlError(null);
                setFeedback(null);
              }}
            />
            <div className="flex items-center gap-2">
              {hasDraft ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canEdit || savingUrl || testing}
                  onClick={() => void saveDraftUrl()}
                >
                  <T>Save</T>
                </Button>
              ) : null}
              {hasSavedWebhook && !hasDraft ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canEdit || savingUrl || testing}
                  onClick={() => void clearSavedUrl()}
                >
                  <T>Clear</T>
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canEdit || savingUrl || testing || (!hasSavedWebhook && !hasDraft)}
                onClick={() => void handleTest()}
              >
                {testing ? <T>Sending…</T> : <T>Send test</T>}
              </Button>
            </div>
          </div>
        }
      />

      <SettingsRow
        {...setting("discord-notification-delay")}
        description={
          <T>Wait this long before sending so threads you pick up right away stay quiet.</T>
        }
        control={
          <Select
            value={String(discord.delayMinutes)}
            disabled={controlsDisabled}
            onValueChange={(value) => {
              const minutes = Number(value);
              if (Number.isInteger(minutes) && minutes >= 0 && minutes <= 60) {
                void patchDiscord({ delayMinutes: minutes });
              }
            }}
          >
            <SelectTrigger
              size="sm"
              className="w-full sm:w-56"
              aria-label={gt`Delay before sending`}
            >
              <SelectValue>{delayLabel}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {DELAY_PRESETS.map((preset) => (
                <SelectItem key={preset.value} hideIndicator value={String(preset.value)}>
                  {m(preset.label)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />

      <SettingsRow
        {...setting("discord-notifications-only-when-needed")}
        description={<T>Approvals, questions, and failures. Finished turns stay quiet.</T>}
        control={
          <Switch
            checked={discord.onlyWhenNeeded}
            disabled={controlsDisabled}
            onCheckedChange={(checked) => void patchDiscord({ onlyWhenNeeded: checked })}
            aria-label={gt`Only when a thread needs you (Discord)`}
          />
        }
      />

      <SettingsRow
        {...setting("discord-notifications-suppress-when-active")}
        description={<T>Skip the Discord notification if you react to any thread while waiting.</T>}
        control={
          <Switch
            checked={discord.suppressWhenActive}
            disabled={controlsDisabled}
            onCheckedChange={(checked) => void patchDiscord({ suppressWhenActive: checked })}
            aria-label={gt`Suppress when active in another thread`}
          />
        }
      />
    </SettingsSection>
  );
}
