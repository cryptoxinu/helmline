// A thread's way out of a limit on the phone, and the one tap that takes it.
import { MessageId } from "@t3tools/contracts/baseSchemas";
import { type LimitOffer, limitOffer } from "@t3tools/fork-core/adapters/limitOffer";

import { useNowMinuteMs } from "../../lib/clock";
import { uuidv4 } from "../../lib/uuid";
import { threadEnvironment } from "../../state/threads";
import { useToldCommand } from "./commands";
import { useMac } from "./plan";
import type { Thread } from "@t3tools/fork-core/adapters/threads";

export type { Thread };

export function useLimitOffer(thread: Thread): {
  readonly offer: LimitOffer | null;
  readonly now: number;
  readonly accept: () => Promise<void>;
} {
  const config = useMac(thread);
  const now = useNowMinuteMs();
  const start = useToldCommand(threadEnvironment.startTurn, "go on after a limit");
  const offer = limitOffer({ thread, config, now });
  return {
    offer,
    now,
    accept: async () => {
      if (!offer?.move) return;
      const { environmentId, id: threadId, runtimeMode, interactionMode } = thread;
      const messageId = MessageId.make(uuidv4());
      await start({
        environmentId,
        input: {
          threadId,
          manualContinuationOfRunId: offer.move.runId,
          modelSelection: offer.move.selection,
          message: { messageId, role: "user", text: "", attachments: [] },
          runtimeMode,
          interactionMode,
          dispatchMode: "start",
          creationSource: "mobile",
        },
      });
    },
  };
}
