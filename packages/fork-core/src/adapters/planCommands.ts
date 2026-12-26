// What Build and "Send changes" do, in the commands of upstream.
import { PlanId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { proposedPlanTitle } from "@t3tools/shared/proposedPlanText";

import type { Mode, PlanVersion } from "../plan.ts";
import { type BuildExtras, buildOrder, type BuildWith } from "../planBuild.ts";
import type { ModelBuilder } from "./builders.ts";

/** Each says whether it reached the Mac and was taken. */
export interface PlanCommands {
  readonly setMode: (mode: Mode) => Promise<boolean>;
  readonly setAccess: (runtimeMode: RuntimeMode) => Promise<boolean>;
  readonly create: (thread: {
    readonly threadId: ThreadId;
    readonly title: string;
    readonly modelSelection: ModelSelection;
    readonly runtimeMode: RuntimeMode;
  }) => Promise<boolean>;
  /** Takes a thread away again in which nothing was said. */
  readonly discard: (threadId: ThreadId) => Promise<boolean>;
  readonly start: (turn: {
    readonly threadId: ThreadId;
    readonly text: string;
    readonly modelSelection: ModelSelection;
    readonly runtimeMode: RuntimeMode;
    readonly interactionMode: Mode;
    readonly freshContext: boolean;
    readonly sourceProposedPlan?: { readonly threadId: ThreadId; readonly planId: PlanId };
  }) => Promise<boolean>;
}

/** A thread as a turn finds it, and the access that was picked for the next one. */
export interface Before {
  readonly threadId: ThreadId;
  readonly mode: Mode;
  readonly access: RuntimeMode;
  readonly pickedAccess: RuntimeMode;
}

const starting = new Set<ThreadId>();

/** One at a time in each thread, so that two taps, or two places with a Build button, start one turn. */
async function alone<A>(threadId: ThreadId, start: () => Promise<A | null>): Promise<A | null> {
  if (starting.has(threadId)) return null;
  starting.add(threadId);
  try {
    return await start();
  } finally {
    starting.delete(threadId);
  }
}

/**
 * A turn takes the mode and the access it finds, so they go first, and come back when it does not start.
 * The mode is always said: it may have changed on another device. It only ever comes back to Plan.
 */
async function startIn(
  before: Before,
  mode: Mode,
  commands: PlanCommands,
  start: () => Promise<boolean>,
): Promise<boolean> {
  const { access, pickedAccess } = before;
  const isOtherAccess = access !== pickedAccess;
  if (isOtherAccess && !(await commands.setAccess(pickedAccess))) return false;
  const isSet = await commands.setMode(mode);
  if (isSet && (await start())) return true;
  if (isSet && before.mode === "plan" && mode !== "plan") await commands.setMode("plan");
  if (isOtherAccess) await commands.setAccess(access);
  return false;
}

/**
 * One Build. In a new thread nothing changes here until it works.
 * @returns the thread that builds, or null when nothing was started
 */
export const runBuild = (input: {
  readonly before: Before;
  readonly newThreadId: ThreadId;
  readonly plan: PlanVersion;
  /** The agent has the plan in its conversation. */
  readonly isRemembered: boolean;
  readonly choice: BuildWith<ModelBuilder>;
  readonly extras: BuildExtras;
  readonly commands: PlanCommands;
}): Promise<ThreadId | null> =>
  alone(input.before.threadId, async () => {
    const { before, newThreadId, plan, choice, extras, commands } = input;
    const { selection: modelSelection } = choice.builder;
    const goesOn = !choice.newThread && !choice.startClean;
    const order = buildOrder(plan, { knowsTheTalk: goesOn && input.isRemembered, ...extras });
    const threadId = choice.newThread ? newThreadId : before.threadId;
    const runtimeMode = before.pickedAccess;
    const start = () =>
      commands.start({
        threadId,
        text: order.text,
        modelSelection,
        runtimeMode,
        interactionMode: "default",
        freshContext: choice.startClean,
        ...(order.reference
          ? { sourceProposedPlan: { threadId: before.threadId, planId: PlanId.make(plan.id) } }
          : {}),
      });
    if (!choice.newThread)
      return (await startIn(before, "default", commands, start)) ? threadId : null;
    const title = proposedPlanTitle(plan.markdown) ?? "Build the plan";
    if (!(await commands.create({ threadId, title, modelSelection, runtimeMode }))) return null;
    if (await start()) {
      if (before.mode !== "default") await commands.setMode("default");
      return threadId;
    }
    await commands.discard(threadId);
    return null;
  });

/** Asks the planner for another version. */
export const runChange = (input: {
  readonly before: Before;
  readonly text: string;
  readonly planner: ModelBuilder;
  readonly commands: PlanCommands;
}): Promise<boolean> => {
  const { before, text, planner, commands } = input;
  const { threadId, pickedAccess: runtimeMode } = before;
  const start = () =>
    commands.start({
      threadId,
      text,
      modelSelection: planner.selection,
      runtimeMode,
      interactionMode: "plan",
      freshContext: false,
    });
  return alone(threadId, async () => (await startIn(before, "plan", commands, start)) || null).then(
    (isStarted) => isStarted === true,
  );
};
