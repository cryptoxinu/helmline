// Ends turns that never start. Whatever holds one up, the thread and its parent hear about it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import { whyToEnd } from "./contract.ts";
import type { StartsPort } from "./port.ts";

const LOOK_EVERY_MS = 30 * 1000;

/** @returns one look at every turn that is starting; the time counts from the first look that saw it */
export function makeSweep(port: StartsPort) {
  const firstSeen = new Map<string, number>();
  let nextLook = 0;

  return Effect.fnUntraced(function* () {
    const now = yield* Clock.currentTimeMillis;
    if (now < nextLook) return;
    nextLook = now + LOOK_EVERY_MS;
    const starts = yield* port.starting;
    const attempts = new Set(starts.map(({ attemptId }) => attemptId));
    for (const id of firstSeen.keys()) if (!attempts.has(id)) firstSeen.delete(id);
    for (const start of starts) {
      const { attemptId, threadId, runId } = start;
      const since = firstSeen.get(attemptId) ?? now;
      firstSeen.set(attemptId, since);
      const reason = whyToEnd(start, now - since);
      if (reason === null) continue;
      // It stays on the list until it is gone, so a failure here is tried again at the next look.
      yield* port.end(start, reason).pipe(
        Effect.andThen(Effect.logWarning("ended a turn that never started", { threadId, runId })),
        Effect.catch((cause) =>
          Effect.logWarning("cannot end a turn that never started", { threadId, runId, cause }),
        ),
      );
    }
  });
}
