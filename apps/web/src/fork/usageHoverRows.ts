import type { ProviderUsageColors } from "@t3tools/contracts/providerInstance";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  normalizeHexColor,
  planUsageWindows,
  remainingPercent,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";

const NAMED_SHORT: Record<string, string> = {
  totalPercentUsed: "All",
  autoPercentUsed: "Auto",
  apiPercentUsed: "API",
  seven_day_sonnet: "Sonnet",
  seven_day_opus: "Opus",
};

const CURSOR_RANK: Record<string, number> = {
  totalPercentUsed: 0,
  autoPercentUsed: 1,
  apiPercentUsed: 2,
};

export interface UsageHoverAccount {
  readonly key: string;
  readonly driver: ServerProvider["driver"];
  readonly label: string;
  readonly accentColor?: string | undefined;
  readonly usageColors?: ProviderUsageColors | undefined;
  readonly windows: readonly ServerProviderUsageWindow[];
}

export interface UsageHoverBar {
  readonly id: string;
  readonly short: string;
  readonly title: string;
  readonly displayed: number;
  readonly color: string | undefined;
  readonly members: readonly {
    key: string;
    label: string;
    window: ServerProviderUsageWindow;
    color: string | undefined;
  }[];
}

export interface UsageHoverRow {
  readonly driver: ServerProvider["driver"];
  readonly label: string;
  readonly bars: readonly UsageHoverBar[];
}

function shortUsageLabel(window: ServerProviderUsageWindow): string {
  const named = NAMED_SHORT[window.id];
  if (named) return named;
  if (window.label.includes(" · ")) return window.label.split(" · ").slice(1).join(" · ");
  const mins = window.windowDurationMins;
  if (typeof mins === "number" && mins > 0 && mins < 24 * 60) return `${Math.round(mins / 60)}h`;
  if (typeof mins === "number" && mins >= 24 * 60) return `${Math.round(mins / 1440)}d`;
  if (window.kind === "weekly") return "7d";
  if (window.kind === "monthly") return "1mo";
  return "5h";
}

function windowRank(driver: string, window: ServerProviderUsageWindow): number {
  const cursorRank = CURSOR_RANK[window.id];
  if (driver === "cursor" && cursorRank !== undefined) return cursorRank;
  const kindRank = ({ session: 0, weekly: 1, monthly: 2, other: 3 } as const)[window.kind] ?? 4;
  if (driver !== "antigravity") return kindRank;
  const id = window.id.toLowerCase();
  const group = id.startsWith("gemini") ? 0 : id.startsWith("3p") ? 1 : 2;
  return group * 10 + kindRank;
}

function visibleWindows<T extends ServerProviderUsageWindow>(
  driver: string,
  windows: readonly T[],
): readonly T[] {
  if (driver !== "cursor") return windows;
  const hasAuto = windows.some((window) => window.id === "autoPercentUsed");
  const hasApi = windows.some((window) => window.id === "apiPercentUsed");
  if (!hasAuto || !hasApi) return windows;
  return windows.filter((window) => window.id !== "totalPercentUsed");
}

function poolWindows(driver: string, accounts: readonly UsageHoverAccount[]) {
  const groups = new Map<
    string,
    {
      window: ServerProviderUsageWindow;
      usedSum: number;
      members: Array<UsageHoverBar["members"][number]>;
      color: string | undefined;
      accentColor: string | undefined;
    }
  >();
  for (const account of accounts) {
    const accountAccent = normalizeHexColor(account.accentColor);
    for (const window of planUsageWindows(driver, account.windows)) {
      const explicitColor =
        account.usageColors && Object.hasOwn(account.usageColors, window.id)
          ? normalizeHexColor(account.usageColors[window.id])
          : undefined;
      const member = {
        key: account.key,
        label: account.label,
        window,
        color: explicitColor ?? accountAccent,
      };
      const key = `${window.kind}:${window.id}`;
      const group = groups.get(key);
      if (!group) {
        groups.set(key, {
          window,
          usedSum: window.usedPercent,
          members: [member],
          color: explicitColor,
          accentColor: accountAccent,
        });
        continue;
      }
      group.usedSum += window.usedPercent;
      group.members.push(member);
      group.color ??= explicitColor;
      group.accentColor ??= accountAccent;
    }
  }
  return [...groups.values()]
    .map((group) => ({
      ...group.window,
      usedPercent: Math.round(group.usedSum / group.members.length),
      color: group.color ?? group.accentColor,
      members: group.members,
    }))
    .sort(
      (left, right) =>
        windowRank(driver, left) - windowRank(driver, right) || left.id.localeCompare(right.id),
    );
}

export function buildUsageHoverRows(
  accounts: readonly UsageHoverAccount[],
  showUsed: boolean,
): UsageHoverRow[] {
  const byDriver = new Map<ServerProvider["driver"], UsageHoverAccount[]>();
  for (const account of accounts) {
    if (account.windows.length === 0) continue;
    const list = byDriver.get(account.driver);
    if (list) list.push(account);
    else byDriver.set(account.driver, [account]);
  }
  const rows: UsageHoverRow[] = [];
  for (const [driver, grouped] of byDriver) {
    const windows = visibleWindows(driver, poolWindows(driver, grouped)).slice(0, 6);
    if (windows.length === 0) continue;
    const label = grouped[0]?.label || driver;
    rows.push({
      driver,
      label,
      bars: windows.map((window) => ({
        id: window.id,
        short: shortUsageLabel(window),
        title: window.label,
        displayed: usageLimitDisplayPercent(remainingPercent(window), showUsed),
        color: window.color,
        members: window.members,
      })),
    });
  }
  return rows.sort((left, right) => left.label.localeCompare(right.label));
}
