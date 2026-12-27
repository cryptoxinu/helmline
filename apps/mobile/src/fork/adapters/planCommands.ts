// Build on the phone, on upstream's commands.
import { MessageId } from "@t3tools/contracts/baseSchemas";
import type { Builders } from "@t3tools/fork-core/adapters/builders";
import { runBuild } from "@t3tools/fork-core/adapters/planCommands";
import type { Plan } from "@t3tools/fork-core/plan";

import { scopedThreadKey } from "../../lib/scopedEntities";
import { uuidv4 } from "../../lib/uuid";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { getComposerDraftSnapshot } from "../../state/use-composer-drafts";
import { useToldCommand } from "./commands";
import { useMac, useSetPlan } from "./plan";
import type { Thread } from "@t3tools/fork-core/adapters/threads";

const isTaken = (result: { readonly _tag: string }): boolean => result._tag === "Success";

/** Builds a plan with the usual builder, and remembers who planned it. */
export function useBuild(
  thread: Thread,
): (plan: Plan, builders: Builders, note: string) => Promise<boolean> {
  const { environmentId, id: threadId, runtimeMode: access } = thread;
  const config = useMac(thread);
  const setMode = useSetPlan(thread, null);
  const setRuntimeMode = useToldCommand(threadEnvironment.setRuntimeMode, "access level");
  const start = useToldCommand(threadEnvironment.startTurn, "build a plan");
  const remember = useToldCommand(serverEnvironment.updateSettings, "planner of plans");
  return async (plan, { planner, usual }, note) => {
    const draft = getComposerDraftSnapshot(scopedThreadKey(environmentId, threadId));
    const isStarted = await runBuild({
      threadId,
      config,
      plan,
      selection: usual.selection,
      startClean: usual.key !== planner.key,
      note,
      access,
      pickedAccess: draft.runtimeMode ?? access,
      commands: {
        setMode,
        setAccess: async (runtimeMode) =>
          isTaken(await setRuntimeMode({ environmentId, input: { threadId, runtimeMode } })),
        start: async ({ text, ...turn }) => {
          const messageId = MessageId.make(uuidv4());
          const message = { messageId, role: "user", text, attachments: [] } as const;
          const how = { dispatchMode: "start", creationSource: "mobile" } as const;
          const input = { ...turn, ...how, threadId, message };
          return isTaken(await start({ environmentId, input }));
        },
      },
    });
    if (isStarted)
      void remember({ environmentId, input: { patch: { planPlanner: planner.selection } } });
    return isStarted;
  };
}
