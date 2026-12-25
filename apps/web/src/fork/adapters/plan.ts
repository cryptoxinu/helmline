// Planning on upstream's thread store, drafts and commands.
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  type ModelSelection,
  type ScopedThreadRef,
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
import { useNavigate } from "@tanstack/react-router";

import { stackedThreadToast, toastManager } from "../../components/ui/toast";
import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { newMessageId, newThreadId } from "../../lib/utils";
import { useQuietThreadProjection, useQuietThreadShell } from "../../state/entities";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useMinute } from "./accounts";

export type { DraftId, ModelSelection, ScopedThreadRef };

export interface PlanTarget {
  readonly threadRef: ScopedThreadRef;
  /** Set while the thread has not been sent yet. */
  readonly draftId: DraftId | null;
  /** The model that gets the next message. */
  readonly selection: ModelSelection;
}

const tell = (title: string, description: string) =>
  toastManager.add(stackedThreadToast({ type: "error", title, description }));

const useServerConfig = ({ environmentId }: ScopedThreadRef) =>
  useAtomValue(serverEnvironment.configValueAtom(environmentId));

export function usePlanFacts({ threadRef, draftId, selection }: PlanTarget): PlanFacts {
  const { environmentId } = threadRef;
  const serverRef = draftId === null ? threadRef : null;
  const shell = useQuietThreadShell(serverRef);
  const drafted = useComposerDraftStore((state) =>
    draftId === null ? undefined : state.getDraftSession(draftId)?.interactionMode,
  );
  return planFactsOf({
    mode: shell?.interactionMode ?? drafted ?? "default",
    selection,
    config: useServerConfig(threadRef),
    thread: useQuietThreadProjection(serverRef)?.projection ?? null,
    mayAct: useEnvironmentScope(environmentId, AuthOrchestrationOperateScope),
    connected:
      useAtomValue(environmentPresentations.connectionPhaseAtom(environmentId)) === "connected",
  });
}

/** A thread's plans for reading, and whether one of them can be built now. */
export function usePlansOf(threadRef: ScopedThreadRef): {
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly building: Building | null;
  readonly mayBuild: boolean;
  readonly cwd: string | undefined;
} {
  const thread = useQuietThreadProjection(threadRef)?.projection ?? null;
  const shell = useQuietThreadShell(threadRef);
  const mayAct = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const isWorking = shell === null || thread === null || isAtWork(thread);
  const versions = thread === null ? [] : versionsIn(thread);
  return {
    versions,
    building: thread === null ? null : buildingIn(thread, versions),
    mayBuild: mayAct && !isWorking,
    cwd: shell?.worktreePath ?? undefined,
  };
}

/** Turns Plan on or off, and says so when that did not reach the Mac. */
export function useSetPlan(
  threadRef: ScopedThreadRef,
  draftId: DraftId | null,
): (mode: Mode) => Promise<boolean> {
  const send = useOrchestrationCommand(threadEnvironment.setInteractionMode, {
    reportFailure: false,
  });
  const { environmentId, threadId } = threadRef;
  return async (interactionMode) => {
    if (draftId !== null) {
      useComposerDraftStore.getState().setDraftThreadContext(draftId, { interactionMode });
      return true;
    }
    const result = await send({ environmentId, input: { threadId, interactionMode } });
    if (result._tag === "Success") return true;
    tell("Plan was not changed", reason(result));
    return false;
  };
}

const reason = (result: Parameters<typeof squashAtomCommandFailure>[0]): string => {
  const error = squashAtomCommandFailure(result);
  return error instanceof Error ? error.message : "Check the connection and try again.";
};

export interface Builders {
  readonly planner: ModelBuilder;
  /** What one tap on Build does. */
  readonly usual: BuildWith<ModelBuilder>;
  readonly groups: ReadonlyArray<BuilderGroup>;
  readonly elsewhere: BuildWith<ModelBuilder>;
  /** Makes it the builder of this and later plans, on every device. */
  readonly choose: (builder: ModelBuilder) => void;
}

export function useBuilders(threadRef: ScopedThreadRef): Builders | null {
  const config = useServerConfig(threadRef);
  const thread = useQuietThreadProjection(threadRef)?.projection ?? null;
  const now = useMinute();
  const save = useAtomCommand(serverEnvironment.updateSettings, "builder of plans");
  if (thread === null || config === null) return null;
  const known = { config, thread, now };
  const planner = builderOf({ ...known, selection: thread.thread.modelSelection });
  const { planBuilder } = config.settings;
  const remembered = planBuilder && builderOf({ ...known, selection: planBuilder });
  const canStartClean = config.environment.capabilities.freshContext === true;
  const builder = usualBuilder(remembered, planner);
  const environmentId = threadRef.environmentId;
  return {
    planner,
    usual: buildWith({ builder, planner, newThread: false, canStartClean }),
    elsewhere: buildWith({ builder, planner, newThread: true, canStartClean }),
    groups: builderGroups(known),
    choose: ({ selection }) =>
      void save({ environmentId, input: { patch: { planBuilder: selection } } }),
  };
}

/** The planner of the last plan, for a thread that has not been sent yet. */
export function useUsualPlanner(threadRef: ScopedThreadRef): ModelBuilder | null {
  const config = useServerConfig(threadRef);
  const now = useMinute();
  const selection = config?.settings.planPlanner ?? null;
  if (selection === null) return null;
  const planner = builderOf({ selection, config, thread: null, now });
  return planner.ready ? planner : null;
}

/** Builds a plan, remembers who planned it, and opens the new thread when it made one. */
export function useBuild(threadRef: ScopedThreadRef) {
  const { environmentId, threadId } = threadRef;
  const shell = useQuietThreadShell(threadRef);
  const setPlan = useSetPlan(threadRef, null);
  const create = useOrchestrationCommand(threadEnvironment.create, { reportFailure: false });
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const remember = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const navigate = useNavigate();
  return async (plan: PlanVersion, choice: BuildWith<ModelBuilder>, extras: BuildExtras) => {
    if (shell === null) return;
    const { runtimeMode, modelSelection: planPlanner } = shell;
    const commands: BuildCommands = {
      setMode: setPlan,
      create: async (input) => {
        const { projectId, branch, worktreePath } = shell;
        const place = { projectId, branch, worktreePath, runtimeMode };
        const thread = { ...input, ...place, interactionMode: "default" as const };
        return succeeded(await create({ environmentId, input: thread }));
      },
      start: async ({ text, ...turn }) =>
        succeeded(
          await start({
            environmentId,
            input: {
              ...turn,
              message: { messageId: newMessageId(), role: "user", text, attachments: [] },
              runtimeMode,
              interactionMode: "default",
              dispatchMode: "start",
            },
          }),
        ),
    };
    const built = await runBuild({
      threadId,
      newThreadId: newThreadId(),
      plan,
      choice,
      extras,
      commands,
    });
    if (built === null) return;
    void remember({ environmentId, input: { patch: { planPlanner } } });
    if (built === threadId) return;
    const params = buildThreadRouteParams(scopeThreadRef(environmentId, built));
    await navigate({ to: "/$environmentId/$threadId", params });
  };
}

function succeeded(result: AtomCommandResult<unknown, unknown>): boolean {
  if (result._tag === "Success") return true;
  tell("The plan is not being built", reason(result));
  return false;
}
