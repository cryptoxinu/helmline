import { assert, it } from "@effect/vitest";
import {
  NodeId,
  type OrchestrationV2PlanArtifact,
  PlanId,
  RunId,
  ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { recordReplaced } from "./replaced.ts";

type Plan = OrchestrationV2PlanArtifact;

const base = (id: string, status: Plan["status"]) => ({
  id: PlanId.make(id),
  threadId: ThreadId.make("thread:plan"),
  runId: RunId.make(`run:${id}`),
  nodeId: NodeId.make(`node:${id}`),
  status,
});
const plan = (id: string, status: Plan["status"] = "active"): Plan => ({
  ...base(id, status),
  kind: "proposed_plan",
  markdown: `# ${id}`,
});
const list: Plan = { ...base("list", "active"), kind: "todo_list", steps: [] };

const replaced = (next: Plan, ...known: ReadonlyArray<Plan>) =>
  recordReplaced(
    () => Effect.succeed({ plans: known }),
    next,
    ({ id, status }) => Effect.succeed(`${id} ${status}`),
  );

it.effect("a new plan takes the place of those before it", () =>
  Effect.gen(function* () {
    const before = [plan("a", "superseded"), plan("b"), plan("built", "completed"), list];
    assert.deepEqual(yield* replaced(plan("c"), ...before), ["b superseded"]);
    // The words of the same plan come in pieces, first as a draft.
    assert.deepEqual(yield* replaced(plan("c"), ...before, plan("c", "draft")), ["b superseded"]);
  }),
);

it.effect("nothing is replaced by a draft, a task list or a plan that is there already", () =>
  Effect.gen(function* () {
    assert.deepEqual(yield* replaced(plan("c", "draft"), plan("b")), []);
    assert.deepEqual(yield* replaced(list, plan("b")), []);
    assert.deepEqual(yield* replaced(plan("b"), plan("b"), plan("c")), []);
  }),
);
