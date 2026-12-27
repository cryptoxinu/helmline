// Planning on upstream's thread store, drafts and commands.
import { useAtomValue } from "@effect/atom-react";
export { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  type Builders as Building,
  builderOf,
  buildersIn,
  type ModelBuilder,
  pickedEffort,
  pickedModel,
} from "@t3tools/fork-core/adapters/builders";
export { effortWords } from "@t3tools/fork-core/adapters/builders";
import { planFactsOf } from "@t3tools/fork-core/adapters/plan";
import type { Mode, PlanFacts } from "@t3tools/fork-core/plan";
import { useState } from "react";

import { stackedThreadToast, toastManager } from "../../components/ui/toast";
import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useQuietThreadProjection, useQuietThreadShell } from "../../state/entities";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
export { observeResize } from "../../lib/observeResize";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { useMinute } from "./accounts";

export type { DraftId, ModelSelection, ScopedThreadRef };

export interface PlanTarget {
  readonly threadRef: ScopedThreadRef;
  /** Set while the thread has not been sent yet. */
  readonly draftId: DraftId | null;
  /** The model that gets the next message. */
  readonly selection: ModelSelection;
}

export const tell = (title: string, description: string) =>
  toastManager.add(stackedThreadToast({ type: "error", title, description }));

export const useServerConfig = ({ environmentId }: ScopedThreadRef) =>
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

/** The mode of a thread that has not been sent yet. */
export const draftMode = (draftId: DraftId | null): Mode =>
  (draftId === null
    ? undefined
    : useComposerDraftStore.getState().getDraftSession(draftId)?.interactionMode) ?? "default";

/** Where the files are that a plan names. */
export const useThreadFolder = (threadRef: ScopedThreadRef): string | undefined =>
  useQuietThreadShell(threadRef)?.worktreePath ?? undefined;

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

export const reason = (result: Parameters<typeof squashAtomCommandFailure>[0]): string => {
  const error = squashAtomCommandFailure(result);
  return error instanceof Error ? error.message : "Check the connection and try again.";
};

export interface Builders extends Building {
  /** Makes it the builder of this and later plans, on every device. */
  readonly choose: (builder: ModelBuilder) => void;
  /** The same for how hard that builder thinks. */
  readonly chooseEffort: (level: string) => void;
}

export function useBuilders(threadRef: ScopedThreadRef): Builders | null {
  const config = useServerConfig(threadRef);
  const thread = useQuietThreadProjection(threadRef)?.projection ?? null;
  const now = useMinute();
  const [picked, setPicked] = useState<ModelSelection | null>(null);
  const save = useAtomCommand(serverEnvironment.updateSettings, "builder of plans");
  if (thread === null || config === null) return null;
  const { environmentId } = threadRef;
  const builders = buildersIn({ config, thread, picked, now });
  const remember = (planBuilder: ModelSelection) => {
    setPicked(planBuilder);
    void save({ environmentId, input: { patch: { planBuilder } } });
  };
  return {
    ...builders,
    choose: (builder) => remember(pickedModel(builders, builder)),
    chooseEffort: (level) => remember(pickedEffort(builders, level)),
  };
}

/** The planner of the last plan, for a thread that has not been sent yet. */
export function useUsualPlanner({ threadRef, draftId }: PlanTarget): ModelBuilder | null {
  const config = useServerConfig(threadRef);
  const projectId = useComposerDraftStore((state) =>
    draftId === null ? null : (state.getDraftSession(draftId)?.projectId ?? null),
  );
  const now = useMinute();
  const selection = config?.settings.planPlanner ?? null;
  if (selection === null) return null;
  const planner = builderOf({ selection, config, thread: null, projectId, now });
  return planner.ready ? planner : null;
}
