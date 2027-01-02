// Threads that are about to change accounts by themselves do not wait for a refill.
import * as Effect from "effect/Effect";
import type { PushPort } from "./port.ts";

/** @param inLine the threads that only wait for their turn to move; told as soon as they no longer do */
export function withoutThoseInLine(port: PushPort, inLine: ReadonlySet<string>): PushPort {
  let held: ReadonlyArray<string> = [];
  return {
    ...port,
    // Leaving the line changes nothing in the thread itself.
    makeTakeChange: () =>
      Effect.map(
        port.makeTakeChange(),
        (hasChanged) => hasChanged || held.some((threadId) => !inLine.has(threadId)),
      ),
    moments: Effect.map(port.moments, (moments) => {
      const isHeld = (threadId: string) => inLine.has(threadId);
      held = moments.flatMap((moment) =>
        moment.kind === "limited" && isHeld(moment.threadId) ? [moment.threadId] : [],
      );
      return moments.filter((moment) => moment.kind !== "limited" || !isHeld(moment.threadId));
    }),
  };
}
