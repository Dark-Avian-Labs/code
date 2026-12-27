import { describe, expect, it } from "vite-plus/test";
import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";

import {
  selectConversationRows,
  selectErrorRows,
  selectSecretRequestRows,
} from "./threadSelections";

function row(type: OrchestrationV2ProjectedTurnItem["item"]["type"]) {
  return {
    visibility: "full",
    item: { type },
  } as unknown as OrchestrationV2ProjectedTurnItem;
}

describe("threadSelections", () => {
  it("keeps error and secret_request rows separate from conversation rows", () => {
    const rows = [
      row("user_message"),
      row("user_input_request"),
      row("assistant_message"),
      row("reasoning"),
      row("error"),
      row("secret_request"),
    ];

    expect(selectConversationRows(rows).map((entry) => entry.item.type)).toEqual([
      "user_message",
      "user_input_request",
    ]);
    expect(selectErrorRows(rows).map((entry) => entry.item.type)).toEqual(["error"]);
    expect(selectSecretRequestRows(rows).map((entry) => entry.item.type)).toEqual([
      "secret_request",
    ]);
  });
});
