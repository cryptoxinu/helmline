// Planning on the phone: upstream's thread store, drafts and commands.
import { useAtomValue } from "@effect/atom-react";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  MessageId,
  type ModelSelection,
  type ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import {
  type BuildCommands,
  type BuilderGroup,
  builderGroups,
  builderOf,
  buildingIn,
  isAtWork,
  type ModelBuilder,
  planFactsOf,
  runBuild,
  versionsIn,
} from "@t3tools/fork-core/adapters/plan";
import {
  type BuildExtras,
  type Building,
  type BuildWith,
  buildWith,
  type Mode,
  type PlanFacts,
  type PlanVersion,
  usualBuilder,
} from "@t3tools/fork-core/plan";
import { useMemo } from "react";

import * as Dialog from "../../components/ui/Dialog";
import { useOpenLinkedThread } from "../../features/threads/useOpenLinkedThread";
import { useNowMinuteMs } from "../../lib/clock";
import { uuidv4 } from "../../lib/uuid";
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

const useThreadRef = ({ environmentId, id }: Thread): ScopedThreadRef =>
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

export interface PlanPlace {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

/** A thread's plans for reading, and the thread itself while one of them can be built. */
export function usePlansOf({ environmentId, threadId }: PlanPlace): {
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly building: Building | null;
  readonly builtFrom: Thread | null;
} {
  const ref = useMemo(() => ({ environmentId, threadId }), [environmentId, threadId]);
  const structure = useQuietThreadStructure(ref)?.projection ?? null;
  const thread = useQuietThreadShell(ref);
  const mayAct = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  if (structure === null) return { versions: [], building: null, builtFrom: null };
  const versions = versionsIn(structure);
  return {
    versions,
    building: buildingIn(structure, versions),
    builtFrom: mayAct && !isAtWork(structure) ? thread : null,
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
  const planner = builderOf({ ...known, selection: structure.thread.modelSelection });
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

/** Builds a plan, remembers who planned it, and opens the new thread when it made one. */
export function useBuild(thread: Thread) {
  const { environmentId, id: threadId, runtimeMode, modelSelection: planPlanner } = thread;
  const setMode = useSetPlan(thread, null);
  const create = useToldCommand(threadEnvironment.create, "new thread for a plan");
  const start = useToldCommand(threadEnvironment.startTurn, "build a plan");
  const remember = useToldCommand(serverEnvironment.updateSettings, "planner of plans");
  const openLinkedThread = useOpenLinkedThread();
  return async (plan: PlanVersion, choice: BuildWith<ModelBuilder>, extras: BuildExtras) => {
    const commands: BuildCommands = {
      setMode,
      create: async (input) => {
        const { projectId, branch, worktreePath } = thread;
        const place = { projectId, branch, worktreePath, runtimeMode };
        const made = { ...input, ...place, interactionMode: "default" as const };
        const result = await create({
          environmentId,
          input: { ...made, creationSource: "mobile" },
        });
        return result._tag === "Success";
      },
      start: async ({ text, ...turn }) => {
        const messageId = MessageId.make(uuidv4());
        const result = await start({
          environmentId,
          input: {
            ...turn,
            message: { messageId, role: "user", text, attachments: [] },
            runtimeMode,
            interactionMode: "default",
            dispatchMode: "start",
            creationSource: "mobile",
          },
        });
        return result._tag === "Success";
      },
    };
    const newThreadId = ThreadId.make(uuidv4());
    const built = await runBuild({ threadId, newThreadId, plan, choice, extras, commands });
    if (built === null) return;
    void remember({ environmentId, input: { patch: { planPlanner } } });
    if (built !== threadId) openLinkedThread({ environmentId, threadId: built });
  };
}
