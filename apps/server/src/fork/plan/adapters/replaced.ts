// A new plan takes the place of the ones before it. Upstream leaves that to each agent, and only some do it, so
// older plans stayed open and were offered for building.
import type { OrchestrationV2PlanArtifact, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

type Plan = OrchestrationV2PlanArtifact;

/** The plans that are not the thread's plan any more once this one is recorded. */
export function replacedBy(plan: Plan, known: ReadonlyArray<Plan>): ReadonlyArray<Plan> {
  const isNew = known.find(({ id }) => id === plan.id)?.status !== "active";
  if (!isNew) return [];
  return known
    .filter(({ id, kind, status }) => id !== plan.id && kind === plan.kind && status === "active")
    .map((older) => ({ ...older, status: "superseded" }));
}

/** An event for each of them, to be recorded with the new plan's own. */
export const recordReplaced = <Event, E1, E2>(
  read: (
    threadId: ThreadId,
    fields: readonly ["plans"],
  ) => Effect.Effect<{ readonly plans: ReadonlyArray<Plan> }, E1>,
  plan: Plan,
  toEvent: (older: Plan) => Effect.Effect<Event, E2>,
): Effect.Effect<ReadonlyArray<Event>, E1 | E2> =>
  plan.kind === "proposed_plan" && plan.status === "active"
    ? read(plan.threadId, ["plans"]).pipe(
        Effect.flatMap(({ plans }) => Effect.forEach(replacedBy(plan, plans), toEvent)),
      )
    : Effect.succeed([]);
