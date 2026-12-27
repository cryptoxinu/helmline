// Build on upstream's commands.
import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { Builders } from "@t3tools/fork-core/adapters/builders";
import { runBuild } from "@t3tools/fork-core/adapters/planCommands";
import type { Plan } from "@t3tools/fork-core/plan";

import { useComposerDraftStore } from "../../composerDraftStore";
import { newMessageId } from "../../lib/utils";
import { useQuietThreadShell } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { reason, tell, useServerConfig, useSetPlan } from "./plan";

function accepted(result: AtomCommandResult<unknown, unknown>, otherwise: string): boolean {
  if (result._tag === "Success") return true;
  tell(otherwise, reason(result));
  return false;
}

/** Builds a plan with the usual builder, and remembers who planned it. */
export function useBuild(
  threadRef: ScopedThreadRef,
): (plan: Plan, builders: Builders, note: string) => Promise<boolean> {
  const { environmentId, threadId } = threadRef;
  const shell = useQuietThreadShell(threadRef);
  const config = useServerConfig(threadRef);
  const quiet = { reportFailure: false } as const;
  const setMode = useSetPlan(threadRef, null);
  const setRuntimeMode = useOrchestrationCommand(threadEnvironment.setRuntimeMode, quiet);
  const start = useOrchestrationCommand(threadEnvironment.startTurn, quiet);
  const remember = useAtomCommand(serverEnvironment.updateSettings, quiet);
  return async (plan, { planner, usual }, note) => {
    if (shell === null) return false;
    const { runtimeMode: access } = shell;
    const picked = useComposerDraftStore.getState().getComposerDraft(threadRef)?.runtimeMode;
    const isStarted = await runBuild({
      threadId,
      config,
      plan,
      selection: usual.selection,
      startClean: usual.key !== planner.key,
      note,
      access,
      pickedAccess: picked ?? access,
      commands: {
        setMode,
        setAccess: async (runtimeMode) =>
          accepted(
            await setRuntimeMode({ environmentId, input: { threadId, runtimeMode } }),
            "The access level was not changed",
          ),
        start: async ({ text, ...turn }) => {
          const messageId = newMessageId();
          const message = { messageId, role: "user", text, attachments: [] } as const;
          const input = { ...turn, threadId, message, dispatchMode: "start" } as const;
          return accepted(await start({ environmentId, input }), "The plan is not being built");
        },
      },
    });
    if (isStarted)
      void remember({ environmentId, input: { patch: { planPlanner: planner.selection } } });
    return isStarted;
  };
}
