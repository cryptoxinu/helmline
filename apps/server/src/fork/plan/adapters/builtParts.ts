// Which steps of a plan were built on their own. It is kept with the plan, because a thread that is opened again loads
// only its last turns, and the apps would take a half-built plan for a new one.
import type { ThreadId, RunId } from "@t3tools/contracts/baseSchemas";
import { readOrder, resumed } from "@t3tools/fork-core/planBuild";
import * as Effect from "effect/Effect";
import type { ProjectionStoreV2 } from "../../../orchestration-v2/ProjectionStore.ts";
import type { ProposedPlan } from "./replaced.ts";

/** What is read of a thread. */
type Store = Pick<ProjectionStoreV2["Service"], "getThreadRecords" | "getMessagesById">;

/** The message that began the work of a turn, however often it was stopped and resumed. */
const firstMessage = Effect.fnUntraced(function* (store: Store, threadId: ThreadId, runId: RunId) {
  const runOf = (id: RunId) =>
    Effect.map(store.getThreadRecords(threadId, ["runs"], { runIds: [id] }), ({ runs }) => runs[0]);
  let run = yield* runOf(runId);
  for (let before = run && resumed(run); before !== undefined; before = run && resumed(run))
    run = yield* runOf(before);
  if (run === undefined) return "";
  const { userMessageId } = run;
  return (yield* store.getMessagesById(threadId, [userMessageId])).get(userMessageId)?.text ?? "";
});

/** An event for the plan of which this turn built some steps; none when it did something else. */
export const recordPart = Effect.fnUntraced(function* <Event, E>(
  store: Store,
  turn: {
    readonly threadId: ThreadId;
    readonly runId: RunId | undefined;
    readonly status: string;
  },
  toEvent: (plan: ProposedPlan) => Effect.Effect<Event, E>,
) {
  const { threadId, runId, status } = turn;
  if (runId === undefined || status !== "completed") return [];
  const order = readOrder(yield* firstMessage(store, threadId, runId));
  if (order === null || order.steps === null) return [];
  const { steps, isFor } = order;
  const { plans } = yield* store.getThreadRecords(threadId, ["plans"]);
  const known = plans.filter((plan) => plan.kind === "proposed_plan");
  const newest = known.find((plan) => plan.status === "active");
  const isMeant = (one: ProposedPlan) => one.status !== "draft" && isFor(one, newest);
  const plan = newest !== undefined && isMeant(newest) ? newest : known.findLast(isMeant);
  if (plan === undefined) return [];
  const others = (plan.builtParts ?? []).filter((part) => part.runId !== runId);
  return [yield* toEvent({ ...plan, builtParts: [...others, { runId, steps }] })];
});
