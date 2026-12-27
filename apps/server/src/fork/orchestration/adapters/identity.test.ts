import { expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { stableCommandId } from "../../../mcp/OrchestratorMcpService.ts";
import type { McpInvocationScope } from "../../../mcp/McpInvocationContext.ts";

function command(session: string, thread: string, key: string) {
  const scope = {
    requestNamespace: session,
    thread: {
      threadId: ThreadId.make(thread),
      providerSessionId: session,
      providerInstanceId: ProviderInstanceId.make("codex"),
    },
  } as McpInvocationScope;
  return stableCommandId({ scope, operation: "delegate-task", requestKey: key });
}
it("replays coordinated launches across sessions only in their original thread", () => {
  const id = "coord:project:step:1";
  expect(command("old", "one", id)).toBe(command("new", "one", id));
  expect(command("old", "one", id)).not.toBe(command("new", "two", id));
  expect(command("old", "one", "plain")).not.toBe(command("new", "one", "plain"));
});
