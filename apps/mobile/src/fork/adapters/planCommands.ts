// Build and "Send changes" on the phone, on upstream's commands.
import { MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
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

import { useOpenLinkedThread } from "../../features/threads/useOpenLinkedThread";
import { scopedThreadKey } from "../../lib/scopedEntities";
import { uuidv4 } from "../../lib/uuid";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { getComposerDraftSnapshot } from "../../state/use-composer-drafts";
import { useQuietThreadStructure } from "../../state/use-thread-detail";
import { useToldCommand } from "./commands";
import { useMac, useSetPlan, useThreadRef } from "./plan";
import type { Thread } from "./threads";

const isTaken = (result: { readonly _tag: string }): boolean => result._tag === "Success";

function useCommands(thread: Thread): PlanCommands {
  const { environmentId, id: threadId } = thread;
  const setMode = useSetPlan(thread, null);
  const setRuntimeMode = useToldCommand(threadEnvironment.setRuntimeMode, "access level");
  const create = useToldCommand(threadEnvironment.create, "new thread for a plan");
  const remove = useToldCommand(threadEnvironment.delete, "empty thread");
  const start = useToldCommand(threadEnvironment.startTurn, "build a plan");
  return {
    setMode,
    setAccess: async (runtimeMode) =>
      isTaken(await setRuntimeMode({ environmentId, input: { threadId, runtimeMode } })),
    create: async (made) => {
      const { projectId, branch, worktreePath } = thread;
      const place = { projectId, branch, worktreePath, interactionMode: "default" } as const;
      const input = { ...made, ...place, creationSource: "mobile" } as const;
      return isTaken(await create({ environmentId, input }));
    },
    discard: async (id) =>
      isTaken(await remove({ environmentId, input: { threadId: id, onlyIfUnused: true } })),
    start: async ({ text, ...turn }) => {
      const messageId = MessageId.make(uuidv4());
      const message = { messageId, role: "user", text, attachments: [] } as const;
      const how = { dispatchMode: "start", creationSource: "mobile" } as const;
      return isTaken(await start({ environmentId, input: { ...turn, ...how, message } }));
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

export function usePlanning(thread: Thread): Planning {
  const { environmentId, id: threadId } = thread;
  const structure = useQuietThreadStructure(useThreadRef(thread))?.projection ?? null;
  const config = useMac(thread);
  const commands = useCommands(thread);
  const remember = useToldCommand(serverEnvironment.updateSettings, "planner of plans");
  const openLinkedThread = useOpenLinkedThread();
  const before = (): Before => {
    const { interactionMode: mode, runtimeMode: access } = thread;
    const draft = getComposerDraftSnapshot(scopedThreadKey(environmentId, threadId));
    return { threadId, mode, access, pickedAccess: draft.runtimeMode ?? access };
  };
  return {
    build: async (plan, choice, extras) => {
      if (structure === null) return false;
      const planPlanner = plannerIn(structure);
      const isRemembered = remembersPlan(structure, versionsIn(structure), plan);
      const newThreadId = ThreadId.make(uuidv4());
      const known = { before: before(), newThreadId, plan, isRemembered };
      const built = await runBuild({ ...known, choice, extras, commands });
      if (built === null) return false;
      void remember({ environmentId, input: { patch: { planPlanner } } });
      if (built !== threadId) openLinkedThread({ environmentId, threadId: built });
      return true;
    },
    change: async (text) => {
      if (structure === null) return false;
      const selection = plannerIn(structure);
      const planner = builderOf({ selection, config, thread: structure, now: Date.now() });
      return runChange({ before: before(), text, planner, commands });
    },
  };
}
