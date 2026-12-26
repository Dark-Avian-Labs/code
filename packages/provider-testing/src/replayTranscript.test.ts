import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { decodeProviderReplayNdjson } from "./replayTranscript.ts";

describe("decodeProviderReplayNdjson", () => {
  it.effect("normalizes upstream T3 Code brand strings inside replay frames", () =>
    Effect.gen(function* () {
      const ndjson = [
        JSON.stringify({
          type: "transcript_start",
          provider: "codex",
          protocol: "codex.app-server",
          version: "1",
          scenario: "T3 Code metadata stays untouched",
        }),
        JSON.stringify({
          type: "expect_outbound",
          label: "initialize",
          frame: {
            id: 1,
            method: "initialize",
            params: {
              clientInfo: { name: "T3 Code", title: "T3 Code", version: "0.0.44" },
              notes: ["<runtime_info>running in T3 Code</runtime_info>"],
            },
          },
        }),
        JSON.stringify({
          type: "emit_inbound",
          label: "userMessage",
          frame: {
            method: "item/completed",
            params: {
              item: {
                content: [{ type: "text", text: "[T3 Code: agent sent this message]" }],
              },
            },
          },
        }),
        JSON.stringify({
          type: "runtime_exit",
          status: "success",
        }),
      ].join("\n");

      const transcript = yield* decodeProviderReplayNdjson(ndjson);

      assert.strictEqual(transcript.scenario, "T3 Code metadata stays untouched");
      assert.deepStrictEqual(transcript.entries, [
        {
          type: "expect_outbound",
          label: "initialize",
          frame: {
            id: 1,
            method: "initialize",
            params: {
              clientInfo: { name: "DAL Code", title: "DAL Code", version: "0.0.44" },
              notes: ["<runtime_info>running in DAL Code</runtime_info>"],
            },
          },
        },
        {
          type: "emit_inbound",
          label: "userMessage",
          frame: {
            method: "item/completed",
            params: {
              item: {
                content: [{ type: "text", text: "[DAL Code: agent sent this message]" }],
              },
            },
          },
        },
        {
          type: "runtime_exit",
          status: "success",
        },
      ]);
    }),
  );
});
