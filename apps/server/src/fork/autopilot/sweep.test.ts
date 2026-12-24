import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import type { Account } from "./contract.ts";
import { AutopilotError, type AutopilotPort, type StoppedThread } from "./port.ts";
import { makeSweep } from "./sweep.ts";

const HOUR = 60 * 60 * 1000;

const account = (id: string): Account => ({
  id,
  label: id,
  vendor: "alpha",
  model: "model-a",
  ready: true,
  takesFromSameVendor: true,
  // Every reading still says 10%, also for the account that just stopped a thread.
  windows: [{ usedPercent: 10, resetsAt: 5 * HOUR, minutes: 300 }],
});

const stopped = (threadId: string, accountId: string): StoppedThread => ({
  threadId,
  runId: `run-${threadId}-${accountId}`,
  accountId,
  model: "model-a",
  resetsAt: HOUR,
});

/** The app as autopilot sees it; a moved thread stops at once on its new account when told so. */
const makeApp = (options: {
  threads: StoppedThread[];
  stopsAgain?: boolean;
  refuses?: string;
  isOff?: boolean;
}) => {
  const moves: string[] = [];
  let threads = options.threads;
  const isOn = !options.isOff;
  const port: AutopilotPort = {
    emptied: new Map(),
    preferences: Effect.succeed({ sameVendor: isOn, otherVendors: isOn }),
    stoppedThreads: Effect.sync(() => threads),
    accountsFor: () => Effect.succeed([account("one"), account("two")]),
    carryOn: (thread, to) =>
      Effect.suspend(() => {
        if (thread.threadId === options.refuses)
          return Effect.fail(new AutopilotError({ cause: "moved on" }));
        moves.push(`${thread.threadId}: ${thread.accountId} -> ${to.id}`);
        threads = threads.filter((other) => other !== thread);
        if (options.stopsAgain) threads = [...threads, stopped(thread.threadId, to.id)];
        return Effect.void;
      }),
  };
  return { moves, emptied: port.emptied, look: makeSweep(port) };
};

it.effect("a thread that stopped goes on with the other account, once", () =>
  Effect.gen(function* () {
    const { moves, look } = makeApp({ threads: [stopped("a", "one")] });
    yield* look();
    yield* look();
    assert.deepEqual(moves, ["a: one -> two"]);
  }),
);

it.effect("a thread does not bounce between two accounts whose readings are out of date", () =>
  Effect.gen(function* () {
    const { moves, look } = makeApp({ threads: [stopped("a", "one")], stopsAgain: true });
    yield* look();
    yield* look();
    yield* look();
    assert.deepEqual(moves, ["a: one -> two"]);
    yield* TestClock.adjust("2 hours");
    yield* look();
    assert.deepEqual(moves.slice(1), ["a: two -> one"]);
  }),
);

it.effect("a thread that cannot be moved does not hold up the next one and is tried again", () =>
  Effect.gen(function* () {
    const options = { threads: [stopped("a", "one"), stopped("b", "one")], refuses: "a" };
    const { moves, look } = makeApp(options);
    yield* look();
    options.refuses = "";
    yield* look();
    assert.deepEqual(moves, ["b: one -> two"]);
    yield* TestClock.adjust("5 minutes");
    yield* look();
    assert.deepEqual(moves.slice(1), ["a: one -> two"]);
  }),
);

it.effect("turned off, it moves nothing but still notes which account is used up", () =>
  Effect.gen(function* () {
    const { moves, emptied, look } = makeApp({ threads: [stopped("a", "one")], isOff: true });
    yield* look();
    assert.deepEqual(moves, []);
    assert.deepEqual([...emptied.values()], [HOUR]);
  }),
);
