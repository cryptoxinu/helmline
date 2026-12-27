import { describe, expect, it } from "vite-plus/test";

import { bucketOf, type ThreadFacts } from "./threads.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const MINUTE = 60_000;

const bucket = (over: Partial<ThreadFacts>) =>
  bucketOf({
    key: "t",
    title: "Fix the flaky test",
    project: "tidewater",
    ask: null,
    status: "idle",
    settled: false,
    snoozedUntil: null,
    askedAt: null,
    startedAt: NOW - 10 * MINUTE,
    finishedAt: NOW - 5 * MINUTE,
    ...over,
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
