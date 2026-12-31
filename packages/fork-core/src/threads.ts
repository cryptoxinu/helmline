// Which bucket a thread belongs in: the same answer on Home, the widget and the Lock Screen card.

export type Bucket = "needsYou" | "failed" | "working" | "waiting" | "done";

/** What a thread wants from the person. */
export type Ask = "command" | "files" | "permission" | "question" | "guest" | "finish" | "plan";

export interface ThreadFacts {
  readonly key: string;
  readonly title: string;
  readonly project: string | null;
  readonly ask: Ask | null;
  readonly status: "working" | "waiting" | "offline" | "limited" | "failed" | "idle";
  readonly settled: boolean;
  /** Put off until then, if it still is; infinity is until somebody takes it back. */
  readonly snoozedUntil: number | null;
  /** When it began to wait for the person. */
  readonly askedAt: number | null;
  readonly startedAt: number | null;
  readonly finishedAt: number | null;
}

const DAY = 24 * 60 * 60_000;

const inWords = (at: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, options).format(at);

/** "2:00 PM" today, "Fri 2:00 PM" within the week, "Fri, Jan 2, 2:00 PM" after that. */
export function clockTime(at: number, now: number): string {
  // Nearly a week away, the day of the week alone could also mean today.
  if (at - now >= 6 * DAY)
    return inWords(at, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  const time = inWords(at, { hour: "numeric", minute: "2-digit" });
  const isToday = inWords(at, { dateStyle: "short" }) === inWords(now, { dateStyle: "short" });
  return isToday ? time : `${inWords(at, { weekday: "short" })} ${time}`;
}

/** "2:00 PM" today, "Fri 2:00 PM" in the last days, "Jan 2" before that. */
export function pastTime(at: number, now: number): string {
  return now - at < 6 * DAY ? clockTime(at, now) : inWords(at, { month: "short", day: "numeric" });
}

export function bucketOf(facts: ThreadFacts): Bucket {
  if (facts.snoozedUntil !== null) return "waiting";
  if (facts.ask !== null && facts.ask !== "plan") return "needsYou";
  if (facts.status === "working") return "working";
  if (facts.settled) return "done";
  if (facts.status === "failed") return "failed";
  if (facts.status !== "idle") return "waiting";
  return facts.ask === "plan" ? "needsYou" : "done";
}

/** A question keeps its age while the thread is opened, read and saved. */
export const lastMoved = (facts: ThreadFacts): number | null => facts.askedAt ?? facts.finishedAt;
