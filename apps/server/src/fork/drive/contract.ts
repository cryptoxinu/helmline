// When a drive counts as frozen, and what a person then reads.

/**
 * `interrupted`: the system gave up on the call, which it does when a frozen drive thaws or is about to freeze.
 * `unknown`: the drive is not there, or could not be asked.
 */
export type Answer = "fine" | "interrupted" | "unknown";

export interface Watched {
  readonly askedAt: number;
  /** Looks in a row at which something was wrong. */
  readonly misses: number;
  readonly frozenSince: number | null;
  /** When and after how long it last came back; the person reads it for a while. */
  readonly back: { readonly at: number; readonly after: number } | null;
}

/** In words, for whoever tells the person. The same id is told once. */
export interface Notice {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}

export const ASK_EVERY_MS = 30_000;
/** A disk that slept needs about ten seconds to turn. */
const SILENT_MS = 20_000;
/** The app itself may be late; then an answer waits to be read, and the next look has it. */
const MISSES = 2;
const BACK_IS_NEWS_MS = 10 * 60_000;
const MINUTE_MS = 60_000;

const OTHER_DRIVE = /^(?:\/Volumes\/[^/]+|\/mnt\/[^/]+|(?:\/run)?\/media\/[^/]+\/[^/]+)(?=\/|$)/;

/** The drives, other than the computer's own, that these folders are on. */
export const drivesOf = (folders: ReadonlyArray<string>): ReadonlyArray<string> => [
  ...new Set(folders.flatMap((folder) => OTHER_DRIVE.exec(folder)?.[0] ?? [])),
];

export const firstAsked = (now: number): Watched => ({
  askedAt: now,
  misses: 0,
  frozenSince: null,
  back: null,
});

/** What one more look says about the drive. */
export function judge(watched: Watched, answer: Answer | null, now: number): Watched {
  // Gone is not back, and one that was never silent is no news.
  if (answer === "unknown" && watched.frozenSince !== null) return watched;
  if (answer === "fine" || answer === "unknown") {
    const { frozenSince } = watched;
    const back = frozenSince === null ? watched.back : { at: now, after: now - frozenSince };
    return { ...watched, misses: 0, frozenSince: null, back };
  }
  if (answer === null && now - watched.askedAt < SILENT_MS) return watched;
  const misses = watched.misses + 1;
  const isFrozen = misses >= MISSES;
  return {
    ...watched,
    misses,
    frozenSince: watched.frozenSince ?? (isFrozen ? watched.askedAt : null),
  };
}

/** Never while the last question is open: each one that hangs is a process that cannot be ended. */
export const isTimeToAsk = (watched: Watched, answer: Answer | null, now: number): boolean =>
  answer !== null &&
  ((watched.misses > 0 && answer !== "unknown") || now - watched.askedAt >= ASK_EVERY_MS);

const nameOf = (drive: string) => drive.slice(drive.lastIndexOf("/") + 1);

const lasting = (ms: number) => {
  const minutes = Math.max(1, Math.round(ms / MINUTE_MS));
  return minutes === 1 ? "a minute" : `${minutes} minutes`;
};

export function noticeOf(drive: string, watched: Watched, now: number): Notice | null {
  const { frozenSince, back } = watched;
  if (frozenSince !== null)
    return {
      id: `drive ${drive} frozen ${frozenSince}`,
      title: `The drive “${nameOf(drive)}” is not answering`,
      body: "Agents that work on it are waiting.",
    };
  if (back === null || now - back.at > BACK_IS_NEWS_MS) return null;
  return {
    id: `drive ${drive} back ${back.at}`,
    title: `The drive “${nameOf(drive)}” is back`,
    body: `It did not answer for ${lasting(back.after)}.`,
  };
}
