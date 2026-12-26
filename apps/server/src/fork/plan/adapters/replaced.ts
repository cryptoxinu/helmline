// A finished plan takes the place of the ones before it. Upstream leaves that to each agent, and only some do it, so
// older plans stayed open and were offered for building.
import type {
  OrchestrationV2PlanArtifact,
  OrchestrationV2TurnItem,
  PlanId,
  ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

export type Plan = OrchestrationV2PlanArtifact;
export type ProposedPlan = Extract<Plan, { kind: "proposed_plan" }>;

export type ReadPlans<E> = (
  threadId: ThreadId,
  fields: readonly ["plans"],
) => Effect.Effect<{ readonly plans: ReadonlyArray<Plan> }, E>;

const isOpen = (plan: Plan): plan is ProposedPlan =>
  plan.kind === "proposed_plan" && plan.status === "active";

const CUT_OFF: ReadonlySet<string> = new Set(["interrupted", "failed", "cancelled"]);

/** What changes when the writing of a plan ends: whole, it replaces the others; cut off, it is no plan. */
export function whenWritten(
  { planId, status }: { readonly planId: PlanId; readonly status: string },
  known: ReadonlyArray<Plan>,
): ReadonlyArray<ProposedPlan> {
  const open = known.filter(isOpen);
  const written = open.find(({ id }) => id === planId);
  if (written === undefined) return [];
  // Some agents call a plan active from its first words on.
  if (CUT_OFF.has(status)) return [{ ...written, status: "draft" }];
  if (status !== "completed") return [];
  return open.filter((plan) => plan !== written).map((plan) => ({ ...plan, status: "superseded" }));
}

/** An event for each of them, to be recorded with the end of the new plan. */
export const recordWritten = <Event, E1, E2>(
  read: ReadPlans<E1>,
  item: OrchestrationV2TurnItem,
  toEvent: (plan: ProposedPlan) => Effect.Effect<Event, E2>,
): Effect.Effect<ReadonlyArray<Event>, E1 | E2> =>
  item.type === "proposed_plan" && (item.status === "completed" || CUT_OFF.has(item.status))
    ? Effect.flatMap(read(item.threadId, ["plans"]), ({ plans }) =>
        Effect.forEach(whenWritten(item, plans), toEvent),
      )
    : Effect.succeed([]);

/** What an agent says about a plan, with what only we know: that it was built, or which parts were. */
export const keepBuilt = <E>(
  read: (threadId: ThreadId, planId: PlanId) => Effect.Effect<Plan | undefined, E>,
  plan: ProposedPlan,
): Effect.Effect<ProposedPlan, E> =>
  Effect.map(read(plan.threadId, plan.id), (known) => {
    if (known?.kind !== "proposed_plan") return plan;
    if (known.status === "completed" && plan.status === "superseded") return known;
    return known.builtParts === undefined ? plan : { ...plan, builtParts: known.builtParts };
  });
