// A turn that was cut off and goes on by itself, and the Stop for it. T3's own Stop is there only
// while a turn runs.
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { mayGoOnAt } from "@t3tools/fork-core/adapters/threads";

import { useQuietThreadShell } from "../../state/entities";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { useMinute } from "./accounts";
import { reason, tell, useServerConfig } from "./plan";

export type { ScopedThreadRef };

export function useWaiting({ environmentId, threadId }: ScopedThreadRef): {
  readonly at: number | null;
  readonly now: number;
  readonly stop: () => Promise<void>;
} {
  const thread = useQuietThreadShell({ environmentId, threadId });
  const settings = useServerConfig({ environmentId, threadId })?.settings;
  const now = useMinute();
  const interrupt = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  return {
    at: thread === null ? null : mayGoOnAt(thread, settings, now),
    now,
    stop: async () => {
      const result = await interrupt({ environmentId, input: { threadId } });
      if (result._tag === "Failure") tell("The thread was not stopped", reason(result));
    },
  };
}
