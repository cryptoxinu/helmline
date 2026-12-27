// What Build does, in the commands of upstream.
import { PlanId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";

import type { Plan } from "../plan.ts";
import { buildOrder } from "../planBuild.ts";

/** What a build sends. */
export interface BuildTurn {
  readonly text: string;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
  readonly interactionMode: "default";
  readonly freshContext: boolean;
  readonly sourceProposedPlan: {
    readonly threadId: ThreadId;
    readonly planId: PlanId;
    readonly runtimeMode: RuntimeMode;
  };
}

const starting = new Set<ThreadId>();

/**
 * One Build. The server turns Plan off and saves the access with the message, or does none of it.
 * One at a time in each thread, so that two taps, or two places with a Build button, start one turn.
 */
export async function runBuild(input: {
  readonly threadId: ThreadId;
  readonly plan: Plan;
  readonly selection: ModelSelection;
  /** Another model starts with the plan alone; the planner goes on with what it knows. */
  readonly startClean: boolean;
  readonly note: string;
  readonly access: RuntimeMode;
  /** Says whether it reached the Mac and was taken. */
  readonly start: (turn: BuildTurn) => Promise<boolean>;
}): Promise<boolean> {
  const { threadId, plan, access } = input;
  if (starting.has(threadId)) return false;
  starting.add(threadId);
  try {
    return await input.start({
      text: buildOrder(plan.markdown, input.note),
      modelSelection: input.selection,
      runtimeMode: access,
      interactionMode: "default",
      freshContext: input.startClean,
      sourceProposedPlan: { threadId, planId: PlanId.make(plan.id), runtimeMode: access },
    });
  } finally {
    starting.delete(threadId);
  }
}
