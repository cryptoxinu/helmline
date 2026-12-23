import { describe, expect, it } from "vite-plus/test";

import { cardThread, type CardThread, ENDED_STAYS_FOR_MS, makeCard } from "./card.ts";
import type { ThreadFacts } from "./threads.ts";

const NOW = Date.parse("2026-01-01T12:00:00.000Z");
const thread = (more: Partial<CardThread> = {}): CardThread => ({
  environmentId: "mac",
  threadId: "t1",
  title: "Fix the login",
  project: "shop",
  phase: "running",
  at: NOW,
  ...more,
});
const card = (...threads: ReadonlyArray<CardThread>) => makeCard("App", threads, NOW);

describe("the card", () => {
  it("puts what needs the person first and counts only what is under way", () => {
    const made = card(
      thread({ threadId: "done", phase: "completed" }),
      thread({ threadId: "busy" }),
      thread({ threadId: "broken", phase: "failed" }),
      thread({ threadId: "asks", phase: "waiting_for_input" }),
    );
    expect(made.activities.map(({ threadId }) => threadId)).toEqual([
      "asks",
      "broken",
      "busy",
      "done",
    ]);
    expect(made.activeCount).toBe(2);
  });

  it("counts threads that have no row", () => {
    const many = Array.from({ length: 9 }, (_, index) => thread({ threadId: `${index}` }));
    expect(card(...many).activeCount).toBe(9);
    expect(card(...many).activities).toHaveLength(4);
  });

  it("lets go of what ended a while ago, not of what still works", () => {
    const at = NOW - ENDED_STAYS_FOR_MS;
    expect(card(thread({ phase: "completed", at })).activities).toEqual([]);
    expect(card(thread({ at })).activities).toHaveLength(1);
  });

  it("is the same while nothing changes", () => {
    const threads = [thread({ at: NOW - 5 })];
    expect(makeCard("App", threads, NOW)).toEqual(makeCard("App", threads, NOW + 60_000));
  });

  it("keeps the order of threads that say the same, however they arrive", () => {
    const [one, two] = [thread({ threadId: "t1", at: 0 }), thread({ threadId: "t2", at: 0 })];
    expect(card(one, two)).toEqual(card(two, one));
  });

  it("leaves rows out when long ids do not fit in one message to Apple", () => {
    const long = Array.from({ length: 4 }, (_, index) =>
      thread({ threadId: `${index}${"x".repeat(299)}` }),
    );
    const made = card(...long);
    expect(made.activeCount).toBe(4);
    expect(made.activities.length).toBeGreaterThan(0);
    expect(new TextEncoder().encode(JSON.stringify(JSON.stringify(made))).length).toBeLessThan(
      3701,
    );
  });

  it("fits in one message to Apple with the longest names", () => {
    const wide = "👩‍👩‍👧‍👦".repeat(40);
    const id = "0123456789abcdef".repeat(4);
    const threads = Array.from({ length: 9 }, () =>
      thread({ environmentId: id, threadId: `thread:${id}`, title: wide, project: null }),
    );
    const props = JSON.stringify(card(...threads));
    const message = JSON.stringify({ aps: { "content-state": { name: "AgentActivity", props } } });
    expect(new TextEncoder().encode(message).length).toBeLessThan(4096 - 200);
  });
});

describe("a thread of Home on the card", () => {
  const facts: ThreadFacts = {
    key: "mac t1",
    title: "Fix the login",
    project: "shop",
    ask: null,
    status: "working",
    settled: false,
    snoozedUntil: null,
    unseen: false,
    error: null,
    refillsAt: null,
    askedAt: null,
    startedAt: NOW,
    finishedAt: null,
  };
  const phaseOf = (more: Partial<ThreadFacts>) =>
    cardThread({ ...facts, ...more }, "mac", "t1")?.phase ?? null;

  it("says what it waits for", () => {
    expect(phaseOf({})).toBe("running");
    expect(phaseOf({ ask: "command" })).toBe("waiting_for_approval");
    expect(phaseOf({ ask: "question" })).toBe("waiting_for_input");
  });
});
