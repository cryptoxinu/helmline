// What the widget and the Lock Screen card say: the threads that need the person first, then those
// at work, then what just ended. The phone and the Mac make it with the same code.

import * as DateTime from "effect/DateTime";
import { bucketOf, lastMoved, type Bucket, type ThreadFacts } from "./threads.ts";

export type CardPhase =
  | "waiting_for_approval"
  | "waiting_for_input"
  | "failed"
  | "running"
  | "completed";

export interface CardThread {
  readonly environmentId: string;
  readonly threadId: string;
  readonly title: string;
  readonly project: string | null;
  readonly phase: CardPhase;
  /** When it got there, in epoch milliseconds. */
  readonly at: number;
}

/** The shape that upstream's two layouts draw. */
export interface Card {
  readonly title: string;
  readonly subtitle: string;
  readonly activeCount: number;
  readonly updatedAt: string;
  readonly activities: ReadonlyArray<{
    readonly environmentId: string;
    readonly threadId: string;
    readonly projectTitle: string;
    readonly threadTitle: string;
    readonly modelTitle: string;
    readonly phase: CardPhase;
    readonly status: string;
    readonly updatedAt: string;
    readonly deepLink: string;
  }>;
}

/** Also the order on the card. */
const PHASES: Readonly<Record<CardPhase, string>> = {
  waiting_for_approval: "Needs you",
  waiting_for_input: "Needs you",
  failed: "Failed",
  running: "Working",
  completed: "Done",
};
const ORDER = Object.keys(PHASES);
const ROWS = 4;
const LONGEST_TITLE = 48;
/** Apple takes 4 KB; the rest is for what goes around the card. */
const MOST_BYTES = 3700;
export const ENDED_STAYS_FOR_MS = 10 * 60_000;

const isActive = ({ phase }: CardThread) => phase !== "completed" && phase !== "failed";
const place = (thread: CardThread) => ORDER.indexOf(thread.phase);
const iso = (at: number) => DateTime.formatIso(DateTime.makeUnsafe(at));

/** Whole characters, also for those that take several units. */
function shorten(text: string): string {
  const characters = Array.from(text);
  if (characters.length <= LONGEST_TITLE) return text;
  return `${characters.slice(0, LONGEST_TITLE - 1).join("")}…`;
}

export const threadLink = (environmentId: string, threadId: string): string =>
  `/threads/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`;

const OF_BUCKET: Readonly<Record<Bucket, CardPhase | null>> = {
  needsYou: "waiting_for_approval",
  failed: "failed",
  working: "running",
  waiting: null,
  done: "completed",
};

/** One thread of Home as a row, or null when it has no place outside the app. */
export function cardThread(
  facts: ThreadFacts,
  environmentId: string,
  threadId: string,
): CardThread | null {
  const phase = OF_BUCKET[bucketOf(facts)];
  if (phase === null || (phase === "completed" && facts.settled)) return null;
  return {
    environmentId,
    threadId,
    title: facts.title,
    project: facts.project,
    phase: facts.ask === "question" && phase !== "running" ? "waiting_for_input" : phase,
    at: (phase === "running" ? facts.startedAt : lastMoved(facts)) ?? 0,
  };
}

/** The card as text inside a message, where every quote takes two characters. */
const bytesOf = (card: Card) =>
  new TextEncoder().encode(JSON.stringify(JSON.stringify(card))).length;

/** Threads that an agent started have long ids; the last rows go when all do not fit. */
function fitting(card: Card): Card {
  if (card.activities.length === 0 || bytesOf(card) <= MOST_BYTES) return card;
  return fitting({ ...card, activities: card.activities.slice(0, -1) });
}

/** @param name the app's name */
export function makeCard(name: string, threads: ReadonlyArray<CardThread>, now: number): Card {
  const shown = threads
    .filter((thread) => isActive(thread) || now - thread.at < ENDED_STAYS_FOR_MS)
    .sort(
      (left, right) =>
        place(left) - place(right) ||
        right.at - left.at ||
        (left.threadId < right.threadId ? -1 : 1),
    );
  const activeCount = shown.filter(isActive).length;
  return fitting({
    title: name,
    subtitle: activeCount === 0 ? "Nothing is running" : `${activeCount} working or waiting`,
    activeCount,
    // The threads' own time, so that the same state always makes the same card.
    updatedAt: iso(Math.max(0, ...shown.map(({ at }) => at))),
    activities: shown.slice(0, ROWS).map((thread) => ({
      environmentId: thread.environmentId,
      threadId: thread.threadId,
      projectTitle: shorten(thread.project ?? ""),
      threadTitle: shorten(thread.title),
      modelTitle: "",
      phase: thread.phase,
      status: PHASES[thread.phase],
      updatedAt: iso(thread.at),
      deepLink: threadLink(thread.environmentId, thread.threadId),
    })),
  });
}
