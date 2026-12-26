// Build and "Send changes" on upstream's commands.
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { builderOf, type ModelBuilder } from "@t3tools/fork-core/adapters/builders";
import { plannerIn, remembersPlan, versionsIn } from "@t3tools/fork-core/adapters/plan";
import {
  type Before,
  type PlanCommands,
  runBuild,
  runChange,
} from "@t3tools/fork-core/adapters/planCommands";
import type { PlanVersion } from "@t3tools/fork-core/plan";
import type { BuildExtras, BuildWith } from "@t3tools/fork-core/planBuild";
import { useNavigate } from "@tanstack/react-router";

import { useComposerDraftStore } from "../../composerDraftStore";
import { newMessageId, newThreadId } from "../../lib/utils";
import { useQuietThreadProjection, useQuietThreadShell } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { reason, tell, useServerConfig, useSetPlan } from "./plan";

function accepted(result: AtomCommandResult<unknown, unknown>, otherwise: string): boolean {
  if (result._tag === "Success") return true;
  tell(otherwise, reason(result));
  return false;
}

function useCommands(threadRef: ScopedThreadRef): PlanCommands {
  const { environmentId, threadId } = threadRef;
  const shell = useQuietThreadShell(threadRef);
  const setMode = useSetPlan(threadRef, null);
  const quiet = { reportFailure: false } as const;
  const setRuntimeMode = useOrchestrationCommand(threadEnvironment.setRuntimeMode, quiet);
  const create = useOrchestrationCommand(threadEnvironment.create, quiet);
  const remove = useOrchestrationCommand(threadEnvironment.delete, quiet);
  const start = useOrchestrationCommand(threadEnvironment.startTurn, quiet);
  return {
    setMode,
    setAccess: async (runtimeMode) =>
      accepted(
        await setRuntimeMode({ environmentId, input: { threadId, runtimeMode } }),
        "The access level was not changed",
      ),
    create: async (made) => {
      if (shell === null) return false;
      const { projectId, branch, worktreePath } = shell;
      const input = {
        ...made,
        projectId,
        branch,
        worktreePath,
        interactionMode: "default",
      } as const;
      return accepted(await create({ environmentId, input }), "No new thread was made");
    },
    discard: async (id) =>
      (await remove({ environmentId, input: { threadId: id, onlyIfUnused: true } }))._tag ===
      "Success",
    start: async ({ text, ...turn }) => {
      const message = { messageId: newMessageId(), role: "user", text, attachments: [] } as const;
      const input = { ...turn, message, dispatchMode: "start" } as const;
      const isBuild = turn.interactionMode === "default";
      return accepted(
        await start({ environmentId, input }),
        isBuild ? "The plan is not being built" : "Your changes were not sent",
      );
    },
  };
}

export interface Planning {
  /** Builds a plan, remembers who planned it, and opens the new thread when it made one. */
  readonly build: (
    plan: PlanVersion,
    choice: BuildWith<ModelBuilder>,
    extras: BuildExtras,
  ) => Promise<boolean>;
  /** Asks the planner for the next version. */
  readonly change: (text: string) => Promise<boolean>;
}

export function usePlanning(threadRef: ScopedThreadRef): Planning {
  const { environmentId, threadId } = threadRef;
  const shell = useQuietThreadShell(threadRef);
  const thread = useQuietThreadProjection(threadRef)?.projection ?? null;
  const config = useServerConfig(threadRef);
  const commands = useCommands(threadRef);
  const remember = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const navigate = useNavigate();
  const before = (): Before | null => {
    if (shell === null) return null;
    const { interactionMode: mode, runtimeMode: access } = shell;
    const picked = useComposerDraftStore.getState().getComposerDraft(threadRef)?.runtimeMode;
    return { threadId, mode, access, pickedAccess: picked ?? access };
  };
  return {
    build: async (plan, choice, extras) => {
      const now = before();
      if (now === null || thread === null) return false;
      const planPlanner = plannerIn(thread);
      const isRemembered = remembersPlan(thread, versionsIn(thread), plan);
      const known = { before: now, newThreadId: newThreadId(), plan, isRemembered };
      const built = await runBuild({ ...known, choice, extras, commands });
      if (built === null) return false;
      void remember({ environmentId, input: { patch: { planPlanner } } });
      if (built !== threadId) {
        const params = buildThreadRouteParams(scopeThreadRef(environmentId, built));
        await navigate({ to: "/$environmentId/$threadId", params });
      }
      return true;
    },
    change: async (text) => {
      const now = before();
      if (now === null || thread === null) return false;
      const selection = plannerIn(thread);
      const planner = builderOf({ selection, config, thread, now: Date.now() });
      return runChange({ before: now, text, planner, commands });
    },
  };
}
