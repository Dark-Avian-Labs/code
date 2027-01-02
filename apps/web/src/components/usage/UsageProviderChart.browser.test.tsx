import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import type { DailyTotals } from "@t3tools/shared/usageMerge";

import "~/index.css";
import { render } from "../../../test/render";
import { UsageProviderChart } from "./UsageProviderChart";

it("scales to the stacked total and shows the matching period on hover", async () => {
  const daily: DailyTotals[] = [1, 6, 3].map((tokens, index) => ({
    day: `2026-06-0${index + 1}`,
    totalTokens: tokens + 2,
    costUsd: 0,
    byProvider: new Map([
      ["codex", { totalTokens: tokens, costUsd: 0 }],
      ["claude", { totalTokens: 2, costUsd: 0 }],
    ]),
  }));
  await using screen = await render(
    <UsageProviderChart
      providers={["codex", "claude"]}
      days={daily.map((day) => day.day)}
      daily={daily}
      hours={[]}
      hourly={[]}
      metric="tokens"
      referenceTime={undefined}
      resolution="day"
      timeZone="UTC"
      hour12={false}
    />,
  );
  const plot = screen.container.querySelector("[aria-hidden] + div")!;
  const peak = plot.firstElementChild!.children[1]!;
  expect(screen.getByText("8", { exact: true }).all().length).toBeGreaterThan(1);
  await page.elementLocator(peak).hover();
  expect(plot.textContent).toContain("Total8");
});
