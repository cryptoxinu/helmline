import { describe, expect, it } from "vite-plus/test";

import { type CardThread, ENDED_STAYS_FOR_MS, makeCard } from "./card.ts";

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
