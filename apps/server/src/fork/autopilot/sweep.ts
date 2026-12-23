// Looks for threads that stopped at a limit and carries each on with an account that has room.
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import { chooseAccount, emptiedKey, emptyUntil } from "./contract.ts";
import type { AutopilotPort, StoppedThread } from "./port.ts";

/** A thread that could not be moved is left alone this long. */
const RETRY_MS = 5 * 60 * 1000;

/** @returns one look at every stopped thread; a thread that fails does not hold up the others */
export function makeSweep(port: AutopilotPort) {
  // A reading can be older than the limit that stopped a thread. Without this, a thread would go
  // back and forth between two accounts that both still look usable.
  const emptied = new Map<string, number>();
  const retryAt = new Map<string, number>();

  const move = Effect.fnUntraced(function* (thread: StoppedThread, now: number) {
    const accounts = yield* port.accountsFor(thread);
    const preferences = yield* port.preferences;
    const current = thread.accountId;
    const next = chooseAccount({ current, accounts, preferences, emptied, now });
    const from = accounts.find((account) => account.id === current);
    if (next === null || from === undefined) return;
    yield* port.carryOn(thread, next, from);
    const { threadId } = thread;
    yield* Effect.logInfo("autopilot moved a thread", { threadId, from: from.id, to: next.id });
  });

  return Effect.fnUntraced(function* () {
    const preferences = yield* port.preferences;
    if (!preferences.sameVendor && !preferences.otherVendors) return;
    const threads = yield* port.stoppedThreads;
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    for (const { accountId, model, resetsAt } of threads) {
      const key = emptiedKey(accountId, model);
      if ((emptied.get(key) ?? 0) <= now) emptied.set(key, emptyUntil(resetsAt, now));
    }
    for (const thread of threads) {
      const { threadId, runId } = thread;
      if ((retryAt.get(runId) ?? 0) > now) continue;
      yield* move(thread, now).pipe(
        Effect.catchCause((cause) => {
          retryAt.set(runId, now + RETRY_MS);
          return Effect.logWarning("autopilot could not move a thread", { threadId, cause });
        }),
      );
    }
  });
}
