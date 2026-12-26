// A finished plan takes the place of the ones before it. Upstream leaves that to each agent, and only some do it, so
// older plans stayed open and were offered for building.
import type {
  OrchestrationV2PlanArtifact,
  OrchestrationV2TurnItem,
  PlanId,
  ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

type Plan = OrchestrationV2PlanArtifact;

/** The plans that are not the thread's plan any more once this one is written to its end. */
export function replacedBy(planId: PlanId, known: ReadonlyArray<Plan>): ReadonlyArray<Plan> {
  const isPlan = known.find(({ id }) => id === planId)?.status === "active";
  if (!isPlan) return [];
  return known
    .filter(
      ({ id, kind, status }) => id !== planId && kind === "proposed_plan" && status === "active",
    )
    .map((older) => ({ ...older, status: "superseded" }));
}

/** An event for each of them, to be recorded with the end of the new plan. */
export const recordReplaced = <Event, E1, E2>(
  read: (
    threadId: ThreadId,
    fields: readonly ["plans"],
  ) => Effect.Effect<{ readonly plans: ReadonlyArray<Plan> }, E1>,
  item: OrchestrationV2TurnItem,
  toEvent: (older: Plan) => Effect.Effect<Event, E2>,
): Effect.Effect<ReadonlyArray<Event>, E1 | E2> =>
  // A plan that was stopped halfway replaces nothing.
  item.type === "proposed_plan" && item.status === "completed"
    ? read(item.threadId, ["plans"]).pipe(
        Effect.flatMap(({ plans }) => Effect.forEach(replacedBy(item.planId, plans), toEvent)),
      )
    : Effect.succeed([]);

/** A plan that was built stays built; an agent that does not know that calls it replaced. */
export const stillBuilt = <E>(
  read: (threadId: ThreadId, planId: PlanId) => Effect.Effect<Plan | undefined, E>,
  plan: Plan,
): Effect.Effect<Plan, E> =>
  plan.kind === "proposed_plan" && plan.status === "superseded"
    ? Effect.map(read(plan.threadId, plan.id), (known) =>
        known?.status === "completed" ? known : plan,
      )
    : Effect.succeed(plan);
