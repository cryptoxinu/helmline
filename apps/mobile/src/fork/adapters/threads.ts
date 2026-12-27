// The phone's threads, their subagents, and what may be done to them.
import { useAtomValue } from "@effect/atom-react";
import { agentStates, time, type Thread } from "@t3tools/fork-core/adapters/threads";
import { askInWords, type AgentState, type Ask } from "@t3tools/fork-core/threads";
import type { SnoozePreset } from "@t3tools/client-runtime/state/thread-settled";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Atom from "effect/reactivity/Atom";
import type { ComponentProps } from "react";

import { useThreadListNow } from "../../features/threads/use-thread-list-now";
import { useThreadListSnoozePresets } from "../../features/threads/useThreadList";
import type { HomeScreen } from "../../features/home/HomeScreen";
import { threadListEnvironmentsAtom } from "../../state/presentation";
import { threadRowPermissionsAtom } from "../../state/thread-row-permissions-atom";
import { environmentThreadDetails, environmentThreadShells } from "../../state/threads";

export { factsOf, threadKey, type Thread } from "@t3tools/fork-core/adapters/threads";
/** What upstream hands its first tab: the threads and everything that can be done to them. */
export type HomeProps = ComponentProps<typeof HomeScreen>;

export function useAgentStates(thread: Thread): ReadonlyArray<AgentState> {
  const children = useAtomValue(
    environmentThreadShells.descendantSubagentsAtom({
      environmentId: thread.environmentId,
      threadId: thread.id,
    }),
  );
  return agentStates(children, {
    startedAt: time(thread.latestRun?.requestedAt),
    running: thread.runningSubagentCount ?? 0,
    asks: thread.pendingSubagentRequest === "user_input",
  });
}

const NOTHING_ASKED = Atom.make(null);

/**
 * The command or the question that a thread waits with. The list leaves these texts out, so this
 * loads the thread; only the few that wait for the person do.
 */
export function useAskInWords(thread: Thread, ask: Ask | null): string | null {
  const needsText = ask === "command" || ask === "question";
  const pending = useAtomValue(
    needsText
      ? environmentThreadDetails.pendingRequestsAtom({
          environmentId: thread.environmentId,
          threadId: thread.id,
        })
      : NOTHING_ASKED,
  );
  if (pending === null) return null;
  // After a reconnect the list is current before the loaded thread is; an older question of the
  // same thread must not show as the one that waits. Nor may one while a subagent asks.
  const id = thread.source.pendingRuntimeRequest?.id;
  const isAsked = (request: { readonly requestId: string }) =>
    id !== undefined && request.requestId === id;
  const text =
    ask === "command"
      ? pending.approvals.find(isAsked)?.detail
      : pending.userInputs.find(isAsked)?.questions[0]?.question;
  return askInWords(ask, text ?? null);
}

/** What a row can do, picked one by one: the whole of `HomeProps` is new at every change. */
export type RowTargets = Pick<
  HomeProps,
  | "onSelectThread"
  | "onSettleThread"
  | "onUnsettleThread"
  | "onNewThreadOnBranch"
  | "onRenameThread"
  | "onDeleteThread"
  | "onSnoozeThread"
  | "onUnsnoozeThread"
>;

const NO_TIMES: ReadonlyArray<SnoozePreset> = [];

export interface RowRights {
  /** This phone may act on the Mac's threads, not only watch them. */
  readonly mayAct: boolean;
  readonly laterTimes: ReadonlyArray<SnoozePreset>;
}

/** The minute, and what may be done to the threads of each Mac. */
export function useHomeClock(threads: ReadonlyArray<Thread>): {
  readonly now: string;
  readonly rightsOn: (environmentId: EnvironmentId) => RowRights;
} {
  const now = useThreadListNow(threads);
  const environments = useAtomValue(threadListEnvironmentsAtom);
  const permissions = useAtomValue(threadRowPermissionsAtom);
  const { presetsByEnvironment } = useThreadListSnoozePresets(
    environments.snoozePresetsByEnvironmentId,
    now,
  );
  return {
    now,
    rightsOn: (environmentId) => ({
      mayAct: permissions.get(environmentId)?.canOperateThread === true,
      laterTimes: environments.snoozeEnvironmentIds.has(environmentId)
        ? (presetsByEnvironment.get(environmentId) ?? NO_TIMES)
        : NO_TIMES,
    }),
  };
}
