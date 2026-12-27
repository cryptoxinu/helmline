// Which bucket a thread belongs in, and the words its row says. The same answer everywhere.

export const BUCKETS = ["needsYou", "failed", "working", "waiting", "done"] as const;
export type Bucket = (typeof BUCKETS)[number];

/** What a subagent is doing, as one piece of the strip. */
export type AgentState = "needsYou" | "failed" | "working" | "done";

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
  /** Finished or failed since the person last opened it. */
  readonly unseen: boolean;
  readonly error: string | null;
  /** When the used-up limit refills. */
  readonly refillsAt: number | null;
  /** When it began to wait for the person. */
  readonly askedAt: number | null;
  readonly startedAt: number | null;
  readonly finishedAt: number | null;
}

export interface HomeRow {
  readonly key: string;
  readonly bucket: Bucket;
  readonly title: string;
  readonly project: string | null;
  readonly detail: string | null;
  /** What it waits for, when it waits for the person. */
  readonly ask: Ask | null;
  /** What the button says, on rows that wait for the person. */
  readonly action: string | null;
  readonly time: string;
  /** The person put it off, and may take it back. */
  readonly isPutOff: boolean;
  /** Its Mac is connected, so what its subagents do is current. */
  readonly reachable: boolean;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Older results that were already opened leave Home. Search still finds them. */
const DONE_STAYS_FOR = DAY;

const ASKS: Readonly<Record<Ask, readonly [detail: string, action: string]>> = {
  command: ["Wants to run a command", "Review"],
  files: ["Wants to change files", "Review"],
  permission: ["Wants permission", "Review"],
  question: ["Has a question", "Answer"],
  guest: ["A guest sent a message", "Review"],
  finish: ["Waits for you to finish a step", "Open"],
  plan: ["Has a plan ready", "Review"],
};

/**
 * The question itself, once its text is known.
 * @param text the command to run or the question to answer
 */
export function askInWords(ask: Ask | null, text: string | null): string | null {
  const line = text?.split("\n").find((one) => one.trim() !== "");
  if (line === undefined) return null;
  if (ask === "command") return `Wants to run ${line.trim()}`;
  return ask === "question" ? firstLine(text) : null;
}

/** "now", "4m", "2h", "3d". */
export function shortAge(from: number | null, now: number): string {
  if (from === null) return "";
  const age = Math.max(0, now - from);
  if (age < MINUTE) return "now";
  if (age < HOUR) return `${Math.floor(age / MINUTE)}m`;
  if (age < DAY) return `${Math.floor(age / HOUR)}h`;
  return `${Math.floor(age / DAY)}d`;
}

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

/** The first line with words in it, without the marks that only matter to a formatter. */
export function firstLine(text: string | null): string | null {
  for (const line of text?.split("\n") ?? []) {
    const plain = line
      .replace(/^[\s#>*-]+/, "")
      .replace(/[*_`]+/g, "")
      .trim();
    if (/[\p{L}\p{N}]/u.test(plain)) return plain;
  }
  return null;
}

function waitingFor(facts: ThreadFacts, now: number): string {
  if (facts.snoozedUntil === Number.POSITIVE_INFINITY) return "Put off";
  if (facts.snoozedUntil !== null) return `Later, ${clockTime(facts.snoozedUntil, now)}`;
  if (facts.status === "offline") return "Your Mac is not connected";
  if (facts.status !== "limited") return "Waiting for another thread";
  if (facts.refillsAt === null) return "Its account has run out";
  return `Its account refills ${clockTime(facts.refillsAt, now)}`;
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

export function homeRow(facts: ThreadFacts, now: number): HomeRow {
  const bucket = bucketOf(facts);
  const ask = bucket === "needsYou" && facts.ask !== null ? ASKS[facts.ask] : null;
  const detail =
    ask?.[0] ??
    (bucket === "failed"
      ? (firstLine(facts.error) ?? "Stopped with an error")
      : bucket === "waiting"
        ? waitingFor(facts, now)
        : null);
  return {
    key: facts.key,
    bucket,
    title: facts.title,
    project: facts.project,
    detail,
    ask: ask === null ? null : facts.ask,
    action: ask?.[1] ?? null,
    time: shortAge(bucket === "working" ? facts.startedAt : lastMoved(facts), now),
    isPutOff: facts.snoozedUntil !== null,
    reachable: facts.status !== "offline",
  };
}

/** Whether two flat records say the same, so that what shows them need not be drawn again. */
export function sameFields<T extends object>(left: T, right: T): boolean {
  const keys = Object.keys(left) as Array<keyof T>;
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.is(left[key], right[key]))
  );
}

function newest(facts: ThreadFacts): number {
  return lastMoved(facts) ?? facts.startedAt ?? 0;
}

/** Every bucket in its fixed order, newest first. Empty ones are left out. */
export function groupThreads(
  threads: ReadonlyArray<ThreadFacts>,
  now: number,
): ReadonlyArray<{ readonly bucket: Bucket; readonly rows: ReadonlyArray<HomeRow> }> {
  const rows = [...threads]
    .sort((left, right) => newest(right) - newest(left))
    .filter(
      (facts) =>
        bucketOf(facts) !== "done" ||
        (facts.unseen && !facts.settled) ||
        now - newest(facts) < DONE_STAYS_FOR,
    )
    .map((facts) => homeRow(facts, now));
  return BUCKETS.map((bucket) => ({
    bucket,
    rows: rows.filter((row) => row.bucket === bucket),
  })).filter((group) => group.rows.length > 0);
}

/** The space keeps the number and its word on one line. */
const part = (count: number, word: string) => `${count}\u00a0${word}`;

/** The top of Home: what matters most, then the rest in one line. */
export function headline(counts: Readonly<Partial<Record<Bucket, number>>>): {
  readonly title: string;
  readonly rest: string;
} {
  const { needsYou = 0, failed = 0, working = 0, waiting = 0, done = 0 } = counts;
  const title =
    needsYou > 0
      ? needsYou === 1
        ? "1 needs you"
        : `${needsYou} need you`
      : failed > 0
        ? `${failed} failed`
        : "All clear";
  const rest = [
    needsYou > 0 && failed > 0 ? part(failed, "failed") : null,
    working > 0 ? part(working, "working") : null,
    waiting > 0 ? part(waiting, "waiting") : null,
    done > 0 ? part(done, "done") : null,
  ].filter((words) => words !== null);
  return { title, rest: rest.length > 0 ? rest.join(" · ") : "Nothing is running" };
}

/** The strip in words: "1 needs you, 4 working, 2 done". */
export function agentsInWords(agents: ReadonlyArray<AgentState>): string {
  const count = (state: AgentState) => agents.filter((agent) => agent === state).length;
  const asking = count("needsYou");
  return [
    asking > 0 ? `${asking} ${asking === 1 ? "needs" : "need"} you` : null,
    count("failed") > 0 ? `${count("failed")} failed` : null,
    count("working") > 0
      ? `${count("working")} ${count("working") === 1 ? "agent" : "agents"} working`
      : null,
    count("done") > 0 ? `${count("done")} done` : null,
  ]
    .filter((part) => part !== null)
    .join(", ");
}
