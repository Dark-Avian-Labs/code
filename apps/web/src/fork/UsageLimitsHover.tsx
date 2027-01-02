import { useAtomValue } from "@effect/atom-react";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import {
  collectLimitAccounts,
  remainingPercent,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import { useGT } from "gt-react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { barColor, LimitDots } from "../components/usage/UsageLimits";
import { useClientSettings } from "../hooks/useSettings";
import { environmentPresentations } from "../state/presentation";
import { buildUsageHoverRows } from "./usageHoverRows";

export function UsageLimitsHoverCard() {
  const gt = useGT();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const accounts = collectLimitAccounts(presentations).map((account) => ({
    key: account.key,
    driver: account.driver,
    label: account.displayName ?? PROVIDER_DISPLAY_NAMES[account.driver] ?? account.driver,
    accentColor: account.accentColor,
    usageColors: account.usageColors,
    windows: account.limits.windows,
  }));
  const rows = buildUsageHoverRows(accounts, showUsed);

  return (
    <div className="max-h-[min(80dvh,var(--available-height))] w-72 max-w-full overflow-y-auto px-1 py-1 text-left">
      <p className="text-sm leading-5 font-medium">{gt`Limits`}</p>
      {rows.length === 0 ? (
        <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{gt`Limits have not loaded yet.`}</p>
      ) : (
        rows.map((row) => (
          <section className="pt-3 pb-1" key={row.driver}>
            <p className="mb-1 text-xs leading-4 font-semibold">{row.label}</p>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
              {row.bars.map((bar) => (
                <div key={bar.id} className="col-span-2 grid grid-cols-subgrid items-center">
                  <span className="max-w-16 truncate text-xs text-muted-foreground">
                    {bar.short}
                  </span>
                  <div
                    className="flex gap-1"
                    role="img"
                    aria-label={
                      showUsed
                        ? gt`${{ label: bar.title }}: ${{ used: bar.displayed }}% used`
                        : gt`${{ label: bar.title }}: ${{ remaining: bar.displayed }}% left`
                    }
                  >
                    {bar.members.map(({ key, window, label, color }) => {
                      const displayed = usageLimitDisplayPercent(
                        remainingPercent(window),
                        showUsed,
                      );
                      return (
                        <Tooltip key={key}>
                          <TooltipTrigger
                            render={
                              <div className="relative h-5 min-w-0 flex-1">
                                <LimitDots
                                  displayed={displayed}
                                  color={color ?? bar.color ?? barColor(row.driver)}
                                />
                              </div>
                            }
                          />
                          <TooltipPopup>
                            {label} · {bar.title}
                          </TooltipPopup>
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
