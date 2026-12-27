import { describe, expect, it } from "vite-plus/test";

import {
  agentsInWords,
  askInWords,
  firstLine,
  groupThreads,
  headline,
  homeRow,
  sameFields,
  shortAge,
} from "./threads.ts";
import type { ThreadFacts } from "./threads.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const MINUTE = 60_000;

const facts = (over: Partial<ThreadFacts> = {}): ThreadFacts => ({
  key: "t",
  title: "Fix the flaky test",
  project: "tidewater",
  ask: null,
  status: "idle",
  settled: false,
  snoozedUntil: null,
  unseen: false,
  error: null,
  refillsAt: null,
  askedAt: null,
  startedAt: NOW - 10 * MINUTE,
  finishedAt: NOW - 5 * MINUTE,
  ...over,
});

const bucket = (over: Partial<ThreadFacts>) => homeRow(facts(over), NOW).bucket;

it("a question shows how long it has waited, not when the thread was last touched", () => {
  const row = homeRow(facts({ ask: "question", askedAt: NOW - 20 * MINUTE, finishedAt: NOW }), NOW);
  expect(row.time).toBe("20m");
});

it("a row says the command or the question itself", () => {
  expect(askInWords("command", "\n git push origin main\n")).toBe(
    "Wants to run git push origin main",
  );
  expect(askInWords("question", "**Which** plan?\nMore.")).toBe("Which plan?");
  expect(askInWords("files", "a.ts")).toBeNull();
  expect(askInWords("command", null)).toBeNull();
});

it("a thread on a Mac that is away waits, and its subagents are not shown as working", () => {
  const row = homeRow(facts({ status: "offline" }), NOW);
  expect([row.bucket, row.reachable]).toEqual(["waiting", false]);
  expect(homeRow(facts({ status: "working" }), NOW).reachable).toBe(true);
});

describe("the bucket of a thread", () => {
  it("puts whatever waits for an answer first, even while the thread works", () => {
    expect(bucket({ ask: "command", status: "working" })).toBe("needsYou");
    expect(bucket({ ask: "question", status: "failed" })).toBe("needsYou");
  });

  it("offers a plan only once the thread has stopped, and not after it is marked done", () => {
    expect(bucket({ ask: "plan" })).toBe("needsYou");
    expect(bucket({ ask: "plan", status: "working" })).toBe("working");
    expect(bucket({ ask: "plan", settled: true })).toBe("done");
  });

  it("keeps a failure the person marked done out of Failed", () => {
    expect(bucket({ status: "failed" })).toBe("failed");
    expect(bucket({ status: "failed", settled: true })).toBe("done");
  });

  it("counts a used-up account, a lost Mac and a thread put off as waiting", () => {
    expect(bucket({ status: "limited" })).toBe("waiting");
    expect(bucket({ status: "offline" })).toBe("waiting");
    expect(bucket({ snoozedUntil: NOW + MINUTE })).toBe("waiting");
  });
});

describe("the words of a row", () => {
  it("names the day of a thread put off for a week, and no day when there is none", () => {
    const detail = (snoozedUntil: number) => homeRow(facts({ snoozedUntil }), NOW).detail;
    expect(detail(NOW + 7 * 24 * 60 * MINUTE)).toMatch(/30/);
    expect(detail(Number.POSITIVE_INFINITY)).toBe("Put off");
  });

  it("has a button only where the person is needed", () => {
    expect(homeRow(facts({ ask: "question" }), NOW).action).toBe("Answer");
    expect(homeRow(facts({ status: "working" }), NOW).action).toBeNull();
  });

  it("says how long a thread has been at work, and nothing it cannot know", () => {
    const row = homeRow(facts({ status: "working" }), NOW);
    expect(row.detail).toBeNull();
    expect(row.time).toBe("10m");
  });

  it("skips lines without words", () => {
    expect(firstLine("---\n```\nHello")).toBe("Hello");
    expect(firstLine("***")).toBeNull();
    expect(firstLine(null)).toBeNull();
  });
});

describe("Home", () => {
  it("keeps the buckets in order, newest first, and leaves empty ones out", () => {
    const groups = groupThreads(
      [
        facts({ key: "old", finishedAt: NOW - 9 * MINUTE }),
        facts({ key: "new", finishedAt: NOW - MINUTE }),
        facts({ key: "ask", ask: "command" }),
      ],
      NOW,
    );
    expect(groups.map((group) => [group.bucket, group.rows.map((row) => row.key)])).toEqual([
      ["needsYou", ["ask"]],
      ["done", ["new", "old"]],
    ]);
  });

  it("lets old results go once they were opened", () => {
    const old = { finishedAt: NOW - 3 * 24 * 60 * MINUTE };
    expect(groupThreads([facts(old)], NOW)).toEqual([]);
    expect(groupThreads([facts({ ...old, unseen: true })], NOW)).toHaveLength(1);
    expect(groupThreads([facts({ ...old, unseen: true, settled: true })], NOW)).toEqual([]);
  });

  it("opens with what matters most", () => {
    expect(headline({ needsYou: 2, failed: 1, working: 3 })).toEqual({
      title: "2 need you",
      rest: "1\u00a0failed · 3\u00a0working",
    });
    expect(headline({ failed: 1 })).toEqual({ title: "1 failed", rest: "Nothing is running" });
    expect(headline({ working: 1 })).toEqual({ title: "All clear", rest: "1\u00a0working" });
  });

  it("says the strip in words", () => {
    expect(agentsInWords(["needsYou", "working", "working", "done"])).toBe(
      "1 needs you, 2 agents working, 1 done",
    );
  });

  it("shortens ages", () => {
    expect([5, 59, 60, 60 * 25].map((m) => shortAge(NOW - m * MINUTE, NOW))).toEqual([
      "5m",
      "59m",
      "1h",
      "1d",
    ]);
  });
});

it("a row that says the same is not drawn again, and one that says anything else is", () => {
  const row = homeRow(facts({ status: "working" }), NOW);
  expect(sameFields(row, homeRow(facts({ status: "working" }), NOW))).toBe(true);
  expect(sameFields(row, homeRow(facts({ status: "working" }), NOW + 5 * MINUTE))).toBe(false);
  expect(sameFields<object>({ a: 1 }, { a: 1, b: undefined })).toBe(false);
});
