import { resolveThreadListRowStatus } from "@t3tools/client-runtime/state/thread-status";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";

import { cardThread } from "../card.ts";
import { waitWords } from "../connection.ts";
import { factsOf, goesOnAt, mayGoOnAt, type Thread } from "./threads.ts";

const NOW = Date.UTC(2026, 0, 1, 12);
const AT = NOW + 15 * 60_000;
const iso = (at: number) => DateTime.formatIso(DateTime.makeUnsafe(at));

/** A turn that lost its connection, as the Mac tells of it while it waits. */
const waiting = {
  id: "thread",
  environmentId: "mac",
  title: "Parser",
  interactionMode: "default",
  settledOverride: null,
  archivedAt: null,
  snoozedUntil: null,
  latestRun: { runId: "run", status: "failed", completedAt: iso(NOW) },
  runtime: { status: "failed", lastErrorClass: "transport_error" },
  limitRecovery: { runId: "run", resetAt: iso(AT), autoResume: true },
  source: { pendingRuntimeRequest: null },
} as unknown as Thread;
const recovery = waiting.limitRecovery!;

it("knows when a turn that was cut off goes on", () => {
  expect(goesOnAt(waiting, NOW)).toBe(AT);
  expect(waitWords(AT, NOW)).toMatchObject({ action: "Stop" });
});

it.each([
  ["it was stopped", { limitRecovery: { ...recovery, autoResume: false } }],
  ["a newer turn started", { latestRun: { ...waiting.latestRun, runId: "newer" } }],
  ["its time has come", { limitRecovery: { ...recovery, resetAt: iso(NOW) } }],
  ["the person settled it", { settledOverride: "settled" }],
  ["it waits for a usage limit", { runtime: { status: "failed", lastErrorClass: "usage_limit" } }],
])("says nothing once %s", (_, change) => {
  expect(goesOnAt({ ...waiting, ...change } as unknown as Thread, NOW)).toBeNull();
});

it("is waiting and not failed on Home, and has no place on the Lock Screen", () => {
  const facts = factsOf(waiting, null, iso(NOW));
  expect(facts.status).toBe("waiting");
  expect(cardThread(facts, "mac", "thread")).toBeNull();
  const stopped = { ...waiting, limitRecovery: { ...recovery, autoResume: false } } as Thread;
  expect(factsOf(stopped, null, iso(NOW)).status).toBe("failed");
});

it("says nothing once the person switched it off", () => {
  const settings = { ...DEFAULT_SERVER_SETTINGS, continueThreadsAfterServerUpdate: true };
  expect(mayGoOnAt(waiting, settings, NOW)).toBe(AT);
  const off = { ...settings, continueThreadsAfterServerUpdate: false };
  expect(mayGoOnAt(waiting, off, NOW)).toBeNull();
});

it("is waiting in upstream's own rows too, and failed once its time is over", () => {
  const until = (resetAt: string, change = {}) =>
    resolveThreadListRowStatus({
      ...waiting,
      runtime: { status: "failed", lastErrorClass: null },
      latestRun: { runId: "run", status: "failed", completedAt: iso(NOW) },
      lastVisitedAt: iso(NOW - 1),
      limitRecovery: { ...recovery, resetAt },
      ...change,
    } as unknown as Thread);
  const LATER = "9999-01-01T00:00:00.000Z";
  expect(until(LATER)).toBe("waiting");
  expect(until(iso(AT))).toBe("failed");
  expect(until(LATER, { limitRecovery: { ...recovery, autoResume: false } })).toBe("failed");
  expect(until(LATER, { limitRecovery: { ...recovery, resetAt: LATER, runId: "older" } })).toBe(
    "failed",
  );
});
