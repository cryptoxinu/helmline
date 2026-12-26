// Planning on the phone: upstream's thread store, drafts and commands.
import { useAtomValue } from "@effect/atom-react";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  type BuilderGroup,
  builderGroups,
  builderOf,
  isAtWork,
  type ModelBuilder,
  planFactsOf,
  plannerIn,
  versionsIn,
  waitingIn,
  workIn,
} from "@t3tools/fork-core/adapters/plan";
import {
  type Mode,
  NO_WORK,
  type PlanFacts,
  planHint,
  type PlanVersion,
  type PlanWork,
} from "@t3tools/fork-core/plan";
import { type BuildWith, buildWith, usualBuilder } from "@t3tools/fork-core/planBuild";
import { useMemo } from "react";

import * as Dialog from "../../components/ui/Dialog";
import { useNowMinuteMs } from "../../lib/clock";
import { useEnvironmentServerConfig, useQuietThreadShell } from "../../state/entities";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import {
  updateComposerDraftSettings,
  useComposerDraftSettings,
} from "../../state/use-composer-drafts";
import { useQuietThreadStructure } from "../../state/use-thread-detail";
import { useToldCommand } from "./commands";
import type { Thread } from "./threads";

export type { ModelSelection, Thread };

export const askForNote = Dialog.prompt;

export const useThreadRef = ({ environmentId, id }: Thread): ScopedThreadRef =>
  useMemo(() => ({ environmentId, threadId: id }), [environmentId, id]);

/** @param draftKey set while the task has not been sent yet */
export function usePlanFacts(thread: Thread, draftKey: string | null): PlanFacts {
  const { environmentId, modelSelection } = thread;
  const isDraft = draftKey !== null;
  const ref = useThreadRef(thread);
  const drafted = useComposerDraftSettings(draftKey).interactionMode;
  const mayAct = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const phase = useAtomValue(environmentPresentations.connectionPhaseAtom(environmentId));
  return planFactsOf({
    mode: (isDraft ? drafted : thread.interactionMode) ?? "default",
    selection: modelSelection,
    config: useEnvironmentServerConfig(environmentId),
    thread: useQuietThreadStructure(isDraft ? null : ref)?.projection ?? null,
    // A task that is written without a connection is sent later, with Plan as it was.
    mayAct: isDraft || mayAct,
    connected: isDraft || phase === "connected",
  });
}

/** The words of the empty message box while Plan is on. */
export const useComposerHint = (thread: Thread, draftKey: string | null): string | null =>
  planHint(usePlanFacts(thread, draftKey), "narrow");

export interface PlanPlace {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

/** A thread's plans for reading, and whether one of them can be built now. */
export function usePlansOf({ environmentId, threadId }: PlanPlace): {
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly work: PlanWork;
  readonly thread: Thread | null;
  readonly mayBuild: boolean;
} {
  const ref = useMemo(() => ({ environmentId, threadId }), [environmentId, threadId]);
  const structure = useQuietThreadStructure(ref)?.projection ?? null;
  const thread = useQuietThreadShell(ref);
  const mayAct = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  if (structure === null) return { versions: [], work: NO_WORK, thread, mayBuild: false };
  const versions = versionsIn(structure);
  return {
    versions,
    work: workIn(structure, versions),
    thread,
    mayBuild: mayAct && !isAtWork(structure) && waitingIn(structure) === 0,
  };
}

/** Turns Plan on or off, and says so when that did not reach the Mac. */
export function useSetPlan(thread: Thread, draftKey: string | null) {
  const { environmentId, id: threadId } = thread;
  const send = useToldCommand(threadEnvironment.setInteractionMode, "plan first");
  return async (interactionMode: Mode): Promise<boolean> => {
    if (draftKey !== null) {
      updateComposerDraftSettings(draftKey, { interactionMode });
      return true;
    }
    const result = await send({ environmentId, input: { threadId, interactionMode } });
    return result._tag === "Success";
  };
}

export const pickModel = (draftKey: string, modelSelection: ModelSelection) =>
  updateComposerDraftSettings(draftKey, { modelSelection });

/** The planner of the last plan, for a task that has not been sent yet. */
export function usualPlanner(
  config: ReturnType<typeof useEnvironmentServerConfig>,
): ModelSelection | null {
  const selection = config?.settings.planPlanner ?? null;
  if (selection === null) return null;
  return builderOf({ selection, config, thread: null, now: Date.now() }).ready ? selection : null;
}

export const useMac = ({ environmentId }: Thread) => useEnvironmentServerConfig(environmentId);

export interface Builders {
  readonly planner: ModelBuilder;
  /** What one tap on Build does. */
  readonly usual: BuildWith<ModelBuilder>;
  readonly elsewhere: BuildWith<ModelBuilder>;
  readonly groups: ReadonlyArray<BuilderGroup>;
  /** Makes it the builder of this and later plans, on every device. */
  readonly choose: (builder: ModelBuilder) => void;
}

export function useBuilders(thread: Thread): Builders | null {
  const { environmentId } = thread;
  const config = useMac(thread);
  const structure = useQuietThreadStructure(useThreadRef(thread))?.projection ?? null;
  const save = useToldCommand(serverEnvironment.updateSettings, "builder of plans");
  const now = useNowMinuteMs();
  if (structure === null || config === null) return null;
  const known = { config, thread: structure, now };
  const planner = builderOf({ ...known, selection: plannerIn(structure) });
  const { planBuilder } = config.settings;
  const remembered = planBuilder && builderOf({ ...known, selection: planBuilder });
  const canStartClean = config.environment.capabilities.freshContext === true;
  const builder = usualBuilder(remembered, planner);
  return {
    planner,
    usual: buildWith({ builder, planner, newThread: false, canStartClean }),
    elsewhere: buildWith({ builder, planner, newThread: true, canStartClean }),
    groups: builderGroups(known),
    choose: ({ selection }) =>
      void save({ environmentId, input: { patch: { planBuilder: selection } } }),
  };
}
