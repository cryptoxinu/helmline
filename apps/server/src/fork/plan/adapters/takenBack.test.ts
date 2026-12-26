import { assert, it } from "@effect/vitest";
import { NodeId, PlanId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type { ProposedPlan } from "./replaced.ts";
import { type Thread, whenTakenBack } from "./takenBack.ts";

const threadId = ThreadId.make("thread:plan");
const id = RunId.make;

/** A plan of the turn with the same name. */
const plan = (
  name: string,
  status: ProposedPlan["status"],
  ...built: ReadonlyArray<string>
): ProposedPlan => ({
  id: PlanId.make(name),
  threadId,
  runId: id(name),
  nodeId: NodeId.make(name),
  kind: "proposed_plan",
  status,
  markdown: "# Plan",
  ...(built.length > 0 && { builtParts: built.map((run) => ({ runId: id(run), steps: ["1"] })) }),
});
const run = (name: string, builds?: string): Thread["runs"][number] => ({
  id: id(name),
  status: "completed",
  ...(builds !== undefined && { sourcePlanRef: { threadId, planId: PlanId.make(builds) } }),
});
/** Only what is read; the rest of a turn item is long. */
const item = (planId: string, ordinal: number, status = "completed") =>
  ({ type: "proposed_plan", planId, ordinal, status }) as unknown as OrchestrationV2TurnItem;

const after = (thread: Thread, ...going: ReadonlyArray<string>) =>
  whenTakenBack(
    thread,
    going.map((name) => id(name)),
  ).map(({ id: of, status, builtParts }) => [
    of,
    status,
    ...(builtParts ?? []).map(({ runId }) => runId),
  ]);

const turnItems = [item("b", 2), item("a", 1), item("c", 3, "cancelled")];

it("the version before is the plan again", () => {
  const plans = [plan("b", "active"), plan("a", "superseded")];
  assert.deepEqual(after({ plans, runs: [run("a"), run("b")], turnItems }, "b"), [["a", "active"]]);
  // Nothing changes when only talk goes.
  assert.deepEqual(
    after({ plans, runs: [run("a"), run("b"), run("talk")], turnItems }, "talk"),
    [],
  );
});

it("a plan the agent took back, or whose turn went earlier, does not return", () => {
  const plans = [plan("a", "superseded"), plan("b", "superseded"), plan("c", "superseded")];
  const runs = [run("a"), { ...run("b"), status: "rolled_back" as const }, run("c"), run("talk")];
  assert.deepEqual(after({ plans, runs, turnItems }, "talk"), [["a", "active"]]);
});

it("a building that is taken back leaves the plan to be built", () => {
  const plans = [plan("a", "completed")];
  const runs = [run("a"), run("build", "a"), run("more", "a")];
  assert.deepEqual(after({ plans, runs, turnItems }, "more"), []);
  assert.deepEqual(after({ plans, runs, turnItems }, "build", "more"), [["a", "active"]]);
  // This one was built in another thread.
  assert.deepEqual(after({ plans, runs: [run("a"), run("talk")], turnItems }, "talk"), []);
});

it("a plan that was built and put away does not make room for an older one", () => {
  const plans = [plan("a", "superseded"), plan("c", "completed")];
  assert.deepEqual(
    after({ plans, runs: [run("a"), run("c"), run("talk")], turnItems }, "talk"),
    [],
  );
});

it("a part that is taken back is not built any more", () => {
  const plans = [plan("a", "active", "one", "two")];
  const runs = [run("a"), run("one"), run("two")];
  assert.deepEqual(after({ plans, runs, turnItems }, "two"), [["a", "active", "one"]]);
});
