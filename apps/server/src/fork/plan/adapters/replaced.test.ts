import { assert, it } from "@effect/vitest";
import { NodeId, PlanId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2PlanArtifact } from "@t3tools/contracts/orchestrationV2";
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

const told = (known: ProposedPlan | undefined, next: ProposedPlan, mode: "plan" | "default") =>
  keepBuilt(
    {
      getPlan: () => Effect.succeed(known),
      getThread: () => Effect.succeed({ interactionMode: mode }),
    },
    next,
  );
const builtParts = [{ runId: RunId.make("r"), steps: ["1"] }];
const ticked = { ...plan("a"), markdown: "# a, one step done" };

it.effect("what an agent says does not undo what was built", () =>
  Effect.gen(function* () {
    const { status } = yield* told(plan("a", "completed"), plan("a", "superseded"), "default");
    assert.equal(status, "completed");
    assert.deepEqual(yield* told({ ...plan("a"), builtParts }, ticked, "default"), {
      ...ticked,
      builtParts,
    });
    assert.equal((yield* told(plan("a", "completed"), ticked, "default")).status, "completed");
    assert.deepEqual(yield* told(undefined, plan("a"), "plan"), plan("a"));
  }),
);

it.effect("a new version that is written over a built one is still to build", () =>
  Effect.gen(function* () {
    const built = { ...plan("a", "completed"), builtParts };
    assert.deepEqual(yield* told(built, ticked, "plan"), ticked);
    assert.deepEqual(yield* told(built, plan("a"), "plan"), built);
  }),
);
