import { expect, it } from "vite-plus/test";
import { agentStates, askOf, type Thread } from "./threads.ts";

// A built plan and the versions before it stay open on the server.
const thread = (interactionMode: "plan" | "default") =>
  ({ interactionMode, hasActionableProposedPlan: true, runtime: null }) as unknown as Thread;

it("asks for a look at the plan only while the thread plans", () => {
  expect(askOf(thread("plan"))).toBe("plan");
  expect(askOf(thread("default"))).toBeNull();
});

type Child = Parameters<typeof agentStates>[0][number];
const child = (request: object | null, status = "running") =>
  ({
    archivedAt: null,
    deletedAt: null,
    status,
    activityRunStatus: status === "running" ? "running" : null,
    pendingRuntimeRequest: request,
  }) as unknown as Child;
const turn = { startedAt: null, running: 0, asks: false };

it("counts a subagent that asks once, though it is also at work", () => {
  const children = [child({ kind: "command" }), child(null)];
  expect(agentStates(children, { ...turn, running: 2 })).toEqual(["needsYou", "working"]);
  // A helper without a thread of its own.
  expect(agentStates(children, { ...turn, running: 3 })).toHaveLength(3);
});

it("leaves a subagent's question to the agent until the thread passes it on", () => {
  const children = [child({ kind: "user_input" })];
  expect(agentStates(children, turn)).toEqual(["working"]);
  expect(agentStates(children, { ...turn, asks: true })).toEqual(["needsYou"]);
  expect(agentStates([child({ kind: "user_input", userOnly: true })], turn)).toEqual(["needsYou"]);
});

it("keeps every one of more than a hundred", () => {
  const children = Array.from({ length: 150 }, () => child(null));
  expect(agentStates(children, { ...turn, running: 150 })).toHaveLength(150);
});
