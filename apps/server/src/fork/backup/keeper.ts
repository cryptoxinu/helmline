// Takes a copy before an upgrade and once a day, and removes the ones that are too old.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import { isDailyDue, isUpgradeDue, nameOf, readNames, toRemove, type Upgrade } from "./contract.ts";
import type { BackupPort } from "./port.ts";

/** How often the daily copy is thought about, and how long a failed one waits. */
const LOOKS_EVERY_MS = 60 * 60 * 1000;

const take = Effect.fn("backup.take")(function* (
  port: BackupPort,
  now: number,
  upgrade: Upgrade | null,
) {
  const made = nameOf(now, upgrade);
  yield* port.copy(made);
  // Only now that the new copy is there may an old one go.
  const copies = readNames(yield* port.names);
  yield* Effect.forEach(toRemove(copies, made, now), port.remove, { discard: true });
});

/** Runs before anything opens the database. Without room for a copy, the app still starts. */
export const copyBeforeUpgrade = Effect.fn("backup.copyBeforeUpgrade")(
  function* (port: BackupPort) {
    const upgrade = yield* port.upgrade;
    if (upgrade === null) return;
    const now = yield* Clock.currentTimeMillis;
    if (!isUpgradeDue(readNames(yield* port.names), upgrade, now)) return;
    yield* port.announce;
    yield* take(port, now, upgrade);
    yield* Effect.logInfo("copied the database before the upgrade", upgrade);
  },
  Effect.catchCause((cause) =>
    Effect.logError("the database is opened without a copy from before", { cause }),
  ),
);

/** @returns one look, which the scheduler repeats every few seconds */
export function makeDaily(port: BackupPort) {
  let nextAt = 0;
  return Effect.fnUntraced(function* () {
    const now = yield* Clock.currentTimeMillis;
    if (now < nextAt) return;
    nextAt = now + LOOKS_EVERY_MS;
    if (isDailyDue(readNames(yield* port.names), now)) yield* take(port, now, null);
  });
}
