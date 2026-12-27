// What every connected Mac does when an account runs out: one answer for all of them.
import { useAtomValue } from "@effect/atom-react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { type LimitOffer, limitOffer } from "@t3tools/fork-core/adapters/limitOffer";

import { newMessageId } from "../../lib/utils";
import { useQuietThreadShell } from "../../state/entities";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { useMinute } from "./accounts";
import { reason, tell, useServerConfig } from "./plan";

export type { ScopedThreadRef };

export function useCompanySwitch(): {
  /** Null when no Mac is connected. */
  readonly isOn: boolean | null;
  readonly change: (isOn: boolean) => void;
} {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const update = useAtomCommand(serverEnvironment.updateSettings, "company switch");
  const macs = [...presentations].flatMap(([environmentId, { serverConfig }]) =>
    serverConfig === null ? [] : [{ environmentId, settings: serverConfig.settings }],
  );
  return {
    isOn: macs.length === 0 ? null : macs.every(({ settings }) => settings.switchProvidersAtLimit),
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
