// What a message sent while the agent works becomes: the same thing its button says.
import type {
  ActiveTurnComposerAction,
  ComposerDispatchMode,
} from "@t3tools/client-runtime/state/composer-dispatch";
import { RunId } from "@t3tools/contracts/baseSchemas";

import type { QueuedThreadMessage } from "../../state/thread-outbox-model";

/**
 * Whether there is a turn to join or wait for, and whether it takes a Steer. Upstream asks both as
 * one question, so a turn that takes none counted as no turn, and a Queue was sent as a plain send.
 */
export const turnUnderWay = (turn: {
  readonly isBusy: boolean;
  readonly canSteer: boolean;
  /** It answers an approval. Without a turn to steer it is a plain send, as upstream has it. */
  readonly isRedirect: boolean;
}) => ({
  running: turn.isBusy && (turn.canSteer || !turn.isRedirect),
  canSteer: turn.canSteer,
});

/** Null is a plain send. The button says Steer while a turn starts, and upstream made it Queue. */
export function followUpMode(
  action: ComposerDispatchMode,
  isStarting: boolean,
): ActiveTurnComposerAction | null {
  if (isStarting && action !== "steer") return "queue";
  return action === "auto" ? null : action;
}

/** A Steer is kept with the turn it was written for: that one may be over before it leaves. */
export const steerTarget = (
  mode: ActiveTurnComposerAction | null,
  activeRunId: RunId | null,
): { readonly steerRunId?: RunId } =>
  mode === "steer" && activeRunId !== null ? { steerRunId: activeRunId } : {};

/**
 * A Steer goes only to the turn it was written for. Once that one is over the message waits for a
 * turn of its own: whatever runs by then is other work. So does one that an older app stored, which
 * does not say which turn it meant.
 */
export function modeFor(
  message: Pick<QueuedThreadMessage, "dispatchMode" | "steerRunId">,
  activeRunId: string | null,
): { readonly dispatchMode: ComposerDispatchMode | "start"; readonly steerRunId?: RunId } {
  const { dispatchMode = "start", steerRunId } = message;
  if (dispatchMode !== "steer") return { dispatchMode };
  return steerRunId !== undefined && steerRunId === activeRunId
    ? { dispatchMode, steerRunId: RunId.make(steerRunId) }
    : { dispatchMode: "queue" };
}
