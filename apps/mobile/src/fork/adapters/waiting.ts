// A turn that was cut off and goes on by itself, and the Stop for it. T3's own Stop is there only
// while a turn runs.
import { goesOnAt, type Thread } from "@t3tools/fork-core/adapters/threads";

import { useNowMinuteMs } from "../../lib/clock";
import { threadEnvironment } from "../../state/threads";
import { useToldCommand } from "./commands";

export type { Thread };

export function useWaiting(thread: Thread) {
  const now = useNowMinuteMs();
  const interrupt = useToldCommand(threadEnvironment.interruptTurn, "stop a waiting turn");
  const { environmentId, id: threadId } = thread;
  return {
    at: goesOnAt(thread, now),
    now,
    stop: () => interrupt({ environmentId, input: { threadId } }),
  };
}
