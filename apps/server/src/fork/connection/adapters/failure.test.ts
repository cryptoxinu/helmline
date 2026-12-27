// oxlint-disable-next-line effecttsgo/node-builtin-import -- reads one of our own source files.
import * as NodeFS from "node:fs";
import { assert, describe, it } from "@effect/vitest";
import { isLostConnection, NEVER_CAME_UP } from "./failure.ts";

describe("isLostConnection", () => {
  it.each([
    ["provider_error", "api_error", "API Error: Unable to connect to API (ConnectionRefused)"],
    ["provider_error", "api_error", "Claude Code: API Error: Connection error."],
    ["transport_error", "unknown", "Claude API connection error."],
    ["transport_error", "claude_request_unanswered", "Claude sent nothing for 10 minutes."],
    ["transport_error", "responseStreamDisconnected", "stream disconnected before completion"],
    ["transport_error", "NETWORK_ERROR", "There was a network issue connecting to Antigravity."],
    ["unknown", null, `${NEVER_CAME_UP}. Retry the turn.`],
  ])("goes on after %s %s: %s", (kind, code, message) => {
    assert.isTrue(isLostConnection({ class: kind, code, message }));
  });

  it.each([
    ["usage_limit", "api_error", "You have hit your limit. Connection to be restored at 5pm."],
    ["provider_error", "api_error", "API Error: Claude's response exceeded the output maximum."],
    ["provider_error", "api_error_500", "API Error: 500 connection to the database lost"],
    ["transport_error", "process_exited_nonzero", "Claude Code exited with code 1."],
    ["permission_error", null, "Sign in to connect."],
    // What an agent's program that crashed leaves behind, in the words of the adapters.
    ["transport_error", null, "The provider runtime failed."],
    ["transport_error", null, "Pi process exited unexpectedly."],
    ["transport_error", null, "GitHub Copilot stopped unexpectedly. Send a message to continue."],
    ["transport_error", null, "OpenCode server exited unexpectedly (1)."],
    ["transport_error", null, "OpenCode event stream ended unexpectedly."],
  ])("leaves %s %s alone: %s", (kind, code, message) => {
    assert.isFalse(isLostConnection({ class: kind, code, message }));
  });

  it("leaves a turn without a failure alone", () => assert.isFalse(isLostConnection(null)));

  it("knows upstream's present wording for a Claude that never came up", () => {
    const adapter = new URL("../../../orchestration-v2/Adapters/ClaudeAdapter.ts", import.meta.url);
    assert.include(NodeFS.readFileSync(adapter, "utf8"), NEVER_CAME_UP);
  });
});
