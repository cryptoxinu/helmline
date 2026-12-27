// What the Macs on the Usage page do when an account runs out, and a thread's way out of a limit.
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { type LimitOffer, limitOffer } from "@t3tools/fork-core/adapters/limitOffer";
import type * as Atom from "effect/reactivity/Atom";

import { newMessageId } from "../../lib/utils";
import { useQuietThreadShell } from "../../state/entities";
import type { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { useMinute } from "./accounts";
import { reason, tell, useServerConfig } from "./plan";

export type { ScopedThreadRef };

type Macs = Atom.Type<typeof environmentPresentations.presentationsWithProvidersAtom>;

/** @param shown the Macs whose limits are on the screen; the others are left alone */
export function useCompanySwitch(shown: Macs): {
  readonly macs: ReadonlyArray<{ readonly name: string; readonly isOn: boolean }>;
  readonly change: (isOn: boolean) => void;
} {
  const update = useAtomCommand(serverEnvironment.updateSettings, "company switch");
  const macs = [...shown].flatMap(([environmentId, { entry, serverConfig }]) =>
    serverConfig === null
      ? []
      : [
          {
            environmentId,
            name: entry.target.label,
            isOn: serverConfig.settings.switchProvidersAtLimit,
          },
        ],
  );
  return {
    macs,
    change: (switchProvidersAtLimit) => {
      for (const { environmentId } of macs)
        void update({ environmentId, input: { patch: { switchProvidersAtLimit } } });
    },
  };
}

/** The thread's way out of a limit, and the one click that takes it. */
export function useLimitOffer(threadRef: ScopedThreadRef): {
  readonly offer: LimitOffer | null;
  readonly now: number;
  readonly accept: () => Promise<void>;
} {
  const thread = useQuietThreadShell(threadRef);
  const config = useServerConfig(threadRef);
  const now = useMinute();
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const offer = limitOffer({ thread, config, now });
  return {
    offer,
    now,
    accept: async () => {
      if (!offer?.move || thread === null) return;
      const { runtimeMode, interactionMode } = thread;
      const result = await start({
        environmentId: threadRef.environmentId,
        input: {
          threadId: threadRef.threadId,
          manualContinuationOfRunId: offer.move.runId,
          modelSelection: offer.move.selection,
          message: { messageId: newMessageId(), role: "user", text: "", attachments: [] },
          runtimeMode,
          interactionMode,
          dispatchMode: "start",
        },
      });
      if (result._tag === "Failure") tell("The thread did not go on", reason(result));
    },
  };
}
