import { assert, it } from "@effect/vitest";
import {
  NodeId,
  type OrchestrationV2PlanArtifact,
  type OrchestrationV2TurnItem,
  PlanId,
  RunId,
  ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { recordReplaced, stillBuilt } from "./replaced.ts";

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

/** Only what is read; the rest of a turn item is long. */
const item = (id: string, status: string, type = "proposed_plan") =>
  ({ type, planId: id, threadId: "thread:plan", status }) as unknown as OrchestrationV2TurnItem;
const replaced = (next: OrchestrationV2TurnItem, ...known: ReadonlyArray<Plan>) =>
  recordReplaced(
    () => Effect.succeed({ plans: known }),
    next,
    ({ id, status }) => Effect.succeed(`${id} ${status}`),
  );

it.effect("a plan that is written to its end takes the place of those before it", () =>
  Effect.gen(function* () {
    const known = [plan("a", "superseded"), plan("b"), plan("built", "completed"), list, plan("c")];
    assert.deepEqual(yield* replaced(item("c", "completed"), ...known), ["b superseded"]);
  }),
);

it.effect("nothing is replaced by half a plan, a task list or an older plan", () =>
  Effect.gen(function* () {
    // Some agents call a plan active from its first words on.
    assert.deepEqual(yield* replaced(item("c", "running"), plan("b"), plan("c")), []);
    assert.deepEqual(yield* replaced(item("c", "interrupted"), plan("b"), plan("c")), []);
    assert.deepEqual(yield* replaced(item("list", "completed", "todo_list"), plan("b"), list), []);
    const older = plan("b", "superseded");
    assert.deepEqual(yield* replaced(item("b", "completed"), older, plan("c")), []);
  }),
);

it.effect("a plan that was built stays built", () =>
  Effect.gen(function* () {
    const after = (known: Plan | undefined, next: Plan) =>
      Effect.map(
        stillBuilt(() => Effect.succeed(known), next),
        ({ status }) => status,
      );
    assert.equal(yield* after(plan("a", "completed"), plan("a", "superseded")), "completed");
    assert.equal(yield* after(plan("a"), plan("a", "superseded")), "superseded");
    assert.equal(yield* after(undefined, plan("a")), "active");
  }),
);
