import { assert, describe, it } from "@effect/vitest";
import { CLAUDE_NEVER_CAME_UP, isLostConnection, waitBeforeNext, WAITS_MS } from "./contract.ts";

describe("isLostConnection", () => {
  it.each([
    ["provider_error", "api_error", "API Error: Unable to connect to API (ConnectionRefused)"],
    ["provider_error", "api_error", "Claude Code: API Error: Connection error."],
    ["transport_error", "unknown", "Claude API connection error."],
    ["transport_error", "claude_request_unanswered", "Claude sent nothing for 10 minutes."],
    ["transport_error", "responseStreamDisconnected", "stream disconnected before completion"],
    ["transport_error", "NETWORK_ERROR", "There was a network issue connecting to Antigravity."],
    ["unknown", null, `${CLAUDE_NEVER_CAME_UP}. Retry the turn.`],
  ])("goes on after %s %s: %s", (kind, code, message) => {
    assert.isTrue(isLostConnection({ class: kind, code, message }));
  });

  it.each([
    ["usage_limit", "api_error", "You have hit your limit. Connection to be restored at 5pm."],
    ["provider_error", "api_error", "API Error: Claude's response exceeded the output maximum."],
    ["provider_error", "api_error_500", "API Error: 500 connection to the database lost"],
    ["transport_error", "process_exited_nonzero", "Claude Code exited with code 1."],
    ["permission_error", null, "Sign in to connect."],
  ])("leaves %s %s alone: %s", (kind, code, message) => {
    assert.isFalse(isLostConnection({ class: kind, code, message }));
  });

  it("leaves a turn without a failure alone", () => assert.isFalse(isLostConnection(null)));
});

describe("waitBeforeNext", () => {
  const chain = (...statuses: ReadonlyArray<string>) =>
    statuses.map((status, at) => ({
      id: `${at}`,
      status,
      restartContinuationOfRunId: at === 0 ? undefined : `${at - 1}`,
    }));
  const waitAfter = (...statuses: ReadonlyArray<string>) => {
    const turns = chain(...statuses);
    return waitBeforeNext(turns.at(-1)!, turns);
  };

  it("waits longer each time and then stops", () => {
    const failed = (count: number) => waitAfter(...Array.from({ length: count }, () => "failed"));
    assert.deepEqual([1, 2, 3, 4].map(failed), [...WAITS_MS]);
    assert.isUndefined(failed(5));
    assert.isUndefined(failed(50));
  });

  it("does not count a restart, or a turn that ended well, as a try", () => {
    assert.equal(waitAfter("failed", "cancelled", "failed"), WAITS_MS[0]);
    assert.equal(waitAfter("failed", "completed", "failed"), WAITS_MS[0]);
  });
});
