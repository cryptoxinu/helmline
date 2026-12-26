// A finished plan takes the place of the ones before it. Upstream leaves that to each agent, and only some do it, so
// older plans stayed open and were offered for building.
import type { PlanId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2AppThread,
  OrchestrationV2PlanArtifact,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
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

/**
 * What an agent says about a plan, with what only we know: that it was built, or which parts were. Some agents have
 * one plan for a whole session: they tick its steps off while building, and write a new version over it.
 */
export const keepBuilt = Effect.fnUntraced(function* <E>(
  store: {
    readonly getPlan: (threadId: ThreadId, planId: PlanId) => Effect.Effect<Plan | undefined, E>;
    readonly getThread: (
      threadId: ThreadId,
    ) => Effect.Effect<Pick<OrchestrationV2AppThread, "interactionMode">, E>;
  },
  plan: ProposedPlan,
) {
  const known = yield* store.getPlan(plan.threadId, plan.id);
  if (known?.kind !== "proposed_plan") return plan;
  const { builtParts } = known;
  const isBuilt = known.status === "completed";
  if (!isBuilt && builtParts === undefined) return plan;
  if (plan.status !== "superseded" && plan.markdown !== known.markdown) {
    const { interactionMode } = yield* store.getThread(plan.threadId);
    if (interactionMode === "plan") return plan;
  }
  const status = isBuilt ? known.status : plan.status;
  return { ...plan, status, ...(builtParts && { builtParts }) };
});
