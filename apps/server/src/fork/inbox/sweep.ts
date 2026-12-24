// Hands waiting messages to the turn that is running, a few at a time and never one by one.
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import { chooseJoining } from "./contract.ts";
import type { BusyThread, InboxPort } from "./port.ts";

/** What was refused is offered again after this long. */
const RETRY_MS = 60 * 1000;

/** @returns one look at every busy thread; a thread that fails does not hold up the others */
export function makeSweep(port: InboxPort) {
  /** When a thread last got messages from agents. */
  const joinedAt = new Map<string, number>();
  /** Threads whose turn takes nothing now, say because it waits for an answer, and single messages. */
  const retryAt = new Map<string, number>();
  const mustWait = (id: string, now: number) => (retryAt.get(id) ?? 0) > now;

  const handOver = Effect.fnUntraced(function* (thread: BusyThread, now: number) {
    const { threadId, turnSince } = thread;
    const waiting = thread.waiting.map((message) => ({
      ...message,
      canJoin: message.canJoin && !mustWait(message.runId, now),
    }));
    const calmSince = Math.max(turnSince, joinedAt.get(threadId) ?? 0);
    let count = 0;
    for (const { runId, isFromPerson } of chooseJoining({ waiting, calmSince, now })) {
      const refusedBy = yield* port.join(threadId, runId).pipe(
        Effect.map((joined) => (joined ? null : threadId)),
        Effect.catchCause((cause) =>
          Effect.logInfo("a message stays in the queue", { threadId, cause }).pipe(
            Effect.as(runId),
          ),
        ),
      );
      if (refusedBy !== null) {
        // The next look decides again without it: what follows must not overtake it.
        retryAt.set(refusedBy, now + RETRY_MS);
        break;
      }
      if (!isFromPerson) joinedAt.set(threadId, now);
      count += 1;
    }
    if (count > 0) yield* Effect.logInfo("waiting messages joined the turn", { threadId, count });
  });

  return Effect.fnUntraced(function* () {
    const threads = yield* port.busyThreads;
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    for (const [id, at] of retryAt) if (at <= now) retryAt.delete(id);
    const busy = new Set(threads.map(({ threadId }) => threadId));
    for (const threadId of joinedAt.keys()) if (!busy.has(threadId)) joinedAt.delete(threadId);
    for (const thread of threads) if (!mustWait(thread.threadId, now)) yield* handOver(thread, now);
  });
}
