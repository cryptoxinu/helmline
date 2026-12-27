import { expect, it } from "vite-plus/test";
import {
  resolveT3McpSummaryAction,
  resolveT3McpToolPresentation,
} from "@t3tools/shared/t3McpToolPresentation";
import { summarizeT3ToolCalls } from "@t3tools/client-runtime/t3ToolSummary";

it("summarizes plan calls without exposing task content or reporting rejected saves as updates", () => {
  const name = "orchestration_plan";
  const action = resolveT3McpSummaryAction(name, {});
  expect(action).toBe("orchestration-plan");
  if (!action) throw new Error("missing plan action");
  expect(resolveT3McpToolPresentation(name)?.displayName).toBe("Check the orchestration plan");
  const summary = (input: unknown, result: unknown) =>
    summarizeT3ToolCalls(action, [
      { input, output: { result: JSON.stringify(result) }, outcome: "completed" },
    ]).label;
  expect(summary({}, { revision: 1 })).toBe("Checked the orchestration plan");
  const update = { revision: 1, patch: { next: "private task" } };
  expect(summary(update, { revision: 2 })).toBe("Updated the orchestration plan");
  expect(summary(update, { revision: 2, conflict: true })).toBe("Plan update conflicted");
});
