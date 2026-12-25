// Asks each drive now and then whether it still answers.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import {
  type Answer,
  drivesOf,
  firstAsked,
  isTimeToAsk,
  judge,
  type Notice,
  noticeOf,
  type Watched,
} from "./contract.ts";
import type { DrivePort } from "./port.ts";

const FIND_EVERY_MS = 60_000;
/** Looks come every five seconds. After a longer gap the Mac slept, and so did the process that asks. */
const GAP_MS = 15_000;

interface Entry {
  readonly watched: Watched;
  readonly answer: () => Answer | null;
}

export function makeKeeper(port: DrivePort) {
  const entries = new Map<string, Entry>();
  let notices: ReadonlyArray<Notice> = [];
  let foundAt = Number.NEGATIVE_INFINITY;
  let lookedAt = Number.NEGATIVE_INFINITY;

  const ask = Effect.fnUntraced(function* (drive: string, watched: Watched) {
    entries.set(drive, { watched, answer: yield* port.ask(drive) });
  });

  /** Drives that projects moved to, and away from. A silent one stays until it answers. */
  const find = Effect.fnUntraced(function* (now: number) {
    if (now - foundAt < FIND_EVERY_MS) return;
    foundAt = now;
    const drives = drivesOf(yield* port.folders);
    for (const [drive, { answer }] of entries)
      if (!drives.includes(drive) && answer() !== null) entries.delete(drive);
    for (const drive of drives) if (!entries.has(drive)) yield* ask(drive, firstAsked(now));
  });

  const lookAt = Effect.fnUntraced(function* (drive: string, entry: Entry, now: number) {
    const answer = entry.answer();
    const slept = answer === null && now - lookedAt > GAP_MS;
    const last = slept ? { ...entry.watched, askedAt: now } : entry.watched;
    const watched = judge(last, answer, now);
    const wasFrozen = entry.watched.frozenSince !== null;
    if (watched.frozenSince !== null && !wasFrozen)
      yield* Effect.logWarning("a drive does not answer", { drive, answer });
    if (watched.frozenSince === null && wasFrozen)
      yield* Effect.logWarning("a drive answers again", { drive, afterMs: watched.back?.after });
    if (isTimeToAsk(watched, answer, now)) yield* ask(drive, { ...watched, askedAt: now });
    else entries.set(drive, { ...entry, watched });
  });

  return {
    look: Effect.fnUntraced(function* () {
      const now = yield* Clock.currentTimeMillis;
      // The list comes from the database; without it the drives of the last look still count.
      yield* find(now).pipe(
        Effect.catch((cause) => Effect.logWarning("the drives could not be listed", { cause })),
      );
      for (const [drive, entry] of entries) yield* lookAt(drive, entry, now);
      lookedAt = now;
      notices = [...entries].flatMap(([drive, { watched }]) => noticeOf(drive, watched, now) ?? []);
    }),
    /** What a person should know now. */
    notices: (): ReadonlyArray<Notice> => notices,
  };
}
