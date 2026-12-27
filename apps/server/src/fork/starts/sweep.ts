// Ends turns that never start. Whatever holds one up, the thread and its parent hear about it.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import { type Start, whyToEnd } from "./contract.ts";
import type { StartsPort } from "./port.ts";

const LOOK_EVERY_MS = 30 * 1000;

/** @returns one look at every turn that is starting; the time counts from the first look that saw it */
export function makeSweep(port: StartsPort) {
  const firstSeen = new Map<string, number>();
  /** Those to end, kept until that is done to the last step: a failed turn is no longer starting. */
  const toEnd = new Map<string, { readonly start: Start; readonly reason: string }>();
  let nextLook = 0;

  return Effect.fnUntraced(function* () {
    const now = yield* Clock.currentTimeMillis;
    if (now < nextLook) return;
    nextLook = now + LOOK_EVERY_MS;
    const starts = yield* port.starting;
    const attempts = new Set(starts.map(({ attemptId }) => attemptId));
    for (const id of firstSeen.keys()) if (!attempts.has(id)) firstSeen.delete(id);
    for (const start of starts) {
      const { attemptId } = start;
      const since = firstSeen.get(attemptId) ?? now;
      firstSeen.set(attemptId, since);
      const reason = whyToEnd(start, now - since);
      if (reason !== null) toEnd.set(attemptId, { start, reason });
    }
    for (const [attemptId, { start, reason }] of toEnd) {
      const { threadId, runId } = start;
      yield* port.end(start, reason).pipe(
        Effect.andThen(Effect.logWarning("ended a turn that never started", { threadId, runId })),
        Effect.andThen(Effect.sync(() => toEnd.delete(attemptId))),
        Effect.catch((cause) =>
          Effect.logWarning("cannot end a turn that never started", { threadId, runId, cause }),
        ),
      );
    }
  });
}
