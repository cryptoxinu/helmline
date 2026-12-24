// What a message that waited on the phone still means when it can go.
import type { QueuedThreadMessage } from "../../state/thread-outbox-model";

type Mode = NonNullable<QueuedThreadMessage["dispatchMode"]>;

/**
 * Steering means the turn that ran when the message was written. When another has begun since, the
 * message waits for that one instead of breaking into it.
 */
export function dispatchModeNow(
  message: Pick<QueuedThreadMessage, "createdAt" | "dispatchMode">,
  latestTurnAskedAt: string | null | undefined,
): Mode | "start" {
  const { createdAt, dispatchMode = "start" } = message;
  if (dispatchMode !== "steer" && dispatchMode !== "restart") return dispatchMode;
  const isLate = Date.parse(latestTurnAskedAt ?? "") > Date.parse(createdAt);
  return isLate ? "queue" : dispatchMode;
}
