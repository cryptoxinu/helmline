// Looks for threads that stopped at a limit and carries each on with an account that has room.
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import {
  chooseAccount,
  emptiedKey,
  emptyUntil,
  HOLD_MS,
  withHolds,
} from "@t3tools/fork-core/accountChoice";
import type { AutopilotPort, StoppedThread } from "./port.ts";

/** A thread that could not be moved is left alone this long. */
const RETRY_MS = 5 * 60 * 1000;

/**
 * When an account runs out, all its threads stop at once, and each one that moves reads its whole
 * conversation again. So they arrive a few at a time: if the new account's reading was wrong, only
 * these few stop there.
 */
const MOST_ARRIVALS = 3;
const ARRIVALS_MS = 60 * 1000;

/** @returns one look at every stopped thread; a thread that fails does not hold up the others */
export function makeSweep(port: AutopilotPort) {
  // A reading can be older than the limit that stopped a thread. Without this, a thread would go
  // back and forth between two accounts that both still look usable.
  const { emptied, inLine } = port;
  const retryAt = new Map<string, number>();
  /** The runs whose limit is in `emptied`, so that one without a refill time counts only once. */
  const noted = new Set<string>();
  const arrivals = new Map<string, ReadonlyArray<number>>();
  const arrivedSince = (account: string, since: number) =>
    (arrivals.get(account) ?? []).filter((at) => at > since);

  /** @returns whether the thread has an account to go to and only waits for its turn */
  const move = Effect.fnUntraced(function* (thread: StoppedThread, now: number) {
    const accounts = yield* port.accountsFor(thread);
    const held = accounts.map((account) =>
      withHolds(account, arrivedSince(account.id, now - HOLD_MS).length),
    );
    const preferences = yield* port.preferences;
    const current = thread.accountId;
    const next = chooseAccount({ current, accounts: held, emptied, now });
    const from = accounts.find((account) => account.id === current);
    if (next === null || from === undefined) return false;
    if (next.vendor === from.vendor) {
      if (!preferences.sameVendor || !from.movesByItself) return false;
    } else {
      if (!preferences.otherVendors) return false;
      // An own account whose room is only set aside for arrivals still comes first.
      const own = chooseAccount({ current, accounts, emptied, now });
      if (own?.vendor === from.vendor) return false;
    }
    if (arrivedSince(next.id, now - ARRIVALS_MS).length >= MOST_ARRIVALS) return true;
    yield* port.carryOn(thread, next, from);
    arrivals.set(next.id, [...arrivedSince(next.id, now - HOLD_MS), now]);
    const { threadId } = thread;
    yield* Effect.logInfo("autopilot moved a thread", { threadId, from: from.id, to: next.id });
    return false;
  });

  return Effect.fnUntraced(function* () {
    const threads = yield* port.stoppedThreads;
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    for (const { runId, accountId, model, resetsAt } of threads) {
      if (noted.has(runId)) continue;
      noted.add(runId);
      const key = emptiedKey(accountId, model);
      emptied.set(key, Math.max(emptied.get(key) ?? 0, emptyUntil(resetsAt, now)));
    }
    const preferences = yield* port.preferences;
    const waiting: Array<string> = [];
    const isOn = preferences.sameVendor || preferences.otherVendors;
    for (const thread of isOn ? threads : []) {
      const { threadId, runId } = thread;
      if ((retryAt.get(runId) ?? 0) > now) continue;
      const waits = yield* move(thread, now).pipe(
        Effect.catchCause((cause) => {
          retryAt.set(runId, now + RETRY_MS);
          return Effect.logWarning("autopilot could not move a thread", { threadId, cause }).pipe(
            Effect.as(false),
          );
        }),
      );
      if (waits) waiting.push(threadId);
    }
    inLine.clear();
    for (const threadId of waiting) inLine.add(threadId);
  });
}
