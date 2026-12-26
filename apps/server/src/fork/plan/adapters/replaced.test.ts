import { assert, it } from "@effect/vitest";
import {
  NodeId,
  type OrchestrationV2PlanArtifact,
  PlanId,
  RunId,
  ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { keepBuilt, type ProposedPlan, whenWritten } from "./replaced.ts";

type Plan = OrchestrationV2PlanArtifact;

const base = (id: string, status: Plan["status"]) => ({
  id: PlanId.make(id),
  threadId: ThreadId.make("thread:plan"),
  runId: RunId.make(`run:${id}`),
  nodeId: NodeId.make(`node:${id}`),
  status,
});
const plan = (id: string, status: Plan["status"] = "active"): ProposedPlan => ({
  ...base(id, status),
  kind: "proposed_plan",
  markdown: `# ${id}`,
});
const list: Plan = { ...base("list", "active"), kind: "todo_list", steps: [] };

const planId = PlanId.make("c");
const changes = (status: string, ...known: ReadonlyArray<Plan>) =>
  whenWritten({ planId, status }, known).map((one) => `${one.id} ${one.status}`);

it("a plan that is written to its end takes the place of those before it", () => {
  const known = [plan("a", "superseded"), plan("b"), plan("built", "completed"), list, plan("c")];
  assert.deepEqual(changes("completed", ...known), ["b superseded"]);
});

it("half a plan replaces nothing, and is no plan once it is cut off", () => {
  // Some agents call a plan active from its first words on.
  assert.deepEqual(changes("running", plan("b"), plan("c")), []);
  assert.deepEqual(changes("interrupted", plan("b"), plan("c")), ["c draft"]);
});

it("an older plan that is told of again replaces nothing", () => {
  assert.deepEqual(changes("completed", plan("c", "superseded"), plan("d")), []);
});

it.effect("what an agent says does not undo what was built", () =>
  Effect.gen(function* () {
    const after = (known: ProposedPlan | undefined, next: ProposedPlan) =>
      keepBuilt(() => Effect.succeed(known), next);
    const isBuilt = yield* after(plan("a", "completed"), plan("a", "superseded"));
    assert.equal(isBuilt.status, "completed");
    const builtParts = [{ runId: RunId.make("r"), steps: ["1"] }];
    const inParts = yield* after({ ...plan("a"), builtParts }, plan("a"));
    assert.deepEqual(inParts.builtParts, builtParts);
    assert.equal((yield* after(undefined, plan("a"))).status, "active");
  }),
);
