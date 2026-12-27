// What Build does, in the commands of upstream.
import { PlanId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import type { ServerConfig } from "@t3tools/contracts/server";

import type { Mode, Plan } from "../plan.ts";
import { buildOrder } from "../planBuild.ts";

/** Each says whether it reached the Mac and was taken. */
export interface PlanCommands {
  readonly setMode: (mode: Mode) => Promise<boolean>;
  readonly setAccess: (runtimeMode: RuntimeMode) => Promise<boolean>;
  readonly start: (turn: {
    readonly text: string;
    readonly modelSelection: ModelSelection;
    readonly runtimeMode: RuntimeMode;
    readonly interactionMode: "default";
    readonly freshContext: boolean;
    readonly sourceProposedPlan: {
      readonly threadId: ThreadId;
      readonly planId: PlanId;
      readonly runtimeMode?: RuntimeMode;
    };
  }) => Promise<boolean>;
}

const starting = new Set<ThreadId>();

/**
 * One Build. The server turns Plan off and saves the access with the message, or does none of it.
 * One at a time in each thread, so that two taps, or two places with a Build button, start one turn.
 */
export async function runBuild(input: {
  readonly threadId: ThreadId;
  readonly config: ServerConfig | null | undefined;
  readonly plan: Plan;
  readonly selection: ModelSelection;
  /** Another model starts with the plan alone; the planner goes on with what it knows. */
  readonly startClean: boolean;
  readonly note: string;
  readonly access: RuntimeMode;
  /** The access that was picked for the next turn. */
  readonly pickedAccess: RuntimeMode;
  readonly commands: PlanCommands;
}): Promise<boolean> {
  const { threadId, plan, pickedAccess, commands } = input;
  if (starting.has(threadId)) return false;
  starting.add(threadId);
  const start = () =>
    commands.start({
      text: buildOrder(plan.markdown, input.note),
      modelSelection: input.selection,
      runtimeMode: pickedAccess,
      interactionMode: "default",
      freshContext: input.startClean,
      sourceProposedPlan: { threadId, planId: PlanId.make(plan.id), runtimeMode: pickedAccess },
    });
  try {
    const isOneStep = input.config?.environment.capabilities.planBuild === true;
    return await (isOneStep ? start() : startInSteps(input, start));
  } finally {
    starting.delete(threadId);
  }
}

/** For a Mac with an older version, which takes no settings with a build: they go first, and come back. */
async function startInSteps(
  { access, pickedAccess, commands }: Parameters<typeof runBuild>[0],
  start: () => Promise<boolean>,
): Promise<boolean> {
  const isOtherAccess = access !== pickedAccess;
  if (isOtherAccess && !(await commands.setAccess(pickedAccess))) return false;
  const isSet = await commands.setMode("default");
  if (isSet && (await start())) return true;
  if (isSet) await commands.setMode("plan");
  if (isOtherAccess) await commands.setAccess(access);
  return false;
}
