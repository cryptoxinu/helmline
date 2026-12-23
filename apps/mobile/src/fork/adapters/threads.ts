// The phone's threads, their subagents, and what may be done to them.
import { useAtomValue } from "@effect/atom-react";
import { agentStates, time, type Thread } from "@t3tools/fork-core/adapters/threads";
import type { AgentState } from "@t3tools/fork-core/threads";
import type { SnoozePreset } from "@t3tools/client-runtime/state/thread-settled";
import type { EnvironmentId } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { useThreadListNow } from "../../features/threads/use-thread-list-now";
import { useThreadListSnoozePresets } from "../../features/threads/useThreadList";
import type { HomeScreen } from "../../features/home/HomeScreen";
import { threadListEnvironmentsAtom } from "../../state/presentation";
import { threadRowPermissionsAtom } from "../../state/thread-row-permissions-atom";
import { environmentThreadShells } from "../../state/threads";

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
  return agentStates(
    children,
    time(thread.latestRun?.requestedAt),
    thread.runningSubagentCount ?? 0,
  );
}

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
        ? (presetsByEnvironment.get(environmentId) ?? [])
        : [],
    }),
  };
}
