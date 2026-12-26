// A thread that is taken back to an earlier turn. Upstream drops the plans of the turns that go; here the plans that
// stay become what they were: the one before is the plan again, and what was built and taken back is not built.
import type { RunId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2Run,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { Plan, ProposedPlan } from "./replaced.ts";

export interface Thread {
  readonly plans: ReadonlyArray<Plan>;
  readonly runs: ReadonlyArray<Pick<OrchestrationV2Run, "id" | "status" | "sourcePlanRef">>;
  /** Where the plans stand in the conversation. */
  readonly turnItems: ReadonlyArray<OrchestrationV2TurnItem>;
}

/** The plans that stay and change when these turns go. */
export function whenTakenBack(
  { plans, runs, turnItems }: Thread,
  going: ReadonlyArray<RunId>,
): ReadonlyArray<ProposedPlan> {
  const gone = new Set([
    ...going,
    ...runs.filter(({ status }) => status === "rolled_back").map(({ id }) => id),
  ]);
  // One that was built was whole, also when the agent put it away afterwards.
  const built = new Set(plans.filter(({ status }) => status === "completed").map(({ id }) => id));
  const places = new Map(
    turnItems.flatMap((item) =>
      item.type === "proposed_plan" && (item.status === "completed" || built.has(item.planId))
        ? [[item.planId, item.ordinal] as const]
        : [],
    ),
  );
  const placeOf = ({ id }: Plan) => places.get(id) ?? -1;
  const stay = plans
    .filter((plan) => plan.kind === "proposed_plan")
    .filter(({ id, runId }) => places.has(id) && (runId === null || !gone.has(runId)))
    .sort((left, right) => placeOf(left) - placeOf(right));
  const newest = stay.at(-1);
  return stay.flatMap((plan) => {
    const builds = runs.filter(({ sourcePlanRef }) => sourcePlanRef?.planId === plan.id);
    // Built in another thread, or by the agent of its own accord: that stays.
    const isBuilt =
      plan.status === "completed" &&
      (builds.length === 0 || builds.some(({ id }) => !gone.has(id)));
    const status = isBuilt ? "completed" : plan === newest ? "active" : "superseded";
    const builtParts = plan.builtParts?.filter(({ runId }) => !gone.has(runId));
    const isSame = status === plan.status && builtParts?.length === plan.builtParts?.length;
    return isSame ? [] : [{ ...plan, status, ...(builtParts && { builtParts }) }];
  });
}
