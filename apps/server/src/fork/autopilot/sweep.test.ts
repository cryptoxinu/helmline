import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import type { Account } from "@t3tools/fork-core/accountChoice";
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
  movesByItself: true,
  // Every reading still says 10%, also for the account that just stopped a thread.
  windows: [{ usedPercent: 10, resetsAt: 5 * HOUR, minutes: 300 }],
});

const stopped = (
  threadId: string,
  accountId: string,
  resetsAt: number | null = HOUR,
): StoppedThread => ({
  threadId,
  runId: `run-${threadId}-${accountId}`,
  accountId,
  model: "model-a",
  resetsAt,
});

/** The app as autopilot sees it; a moved thread stops at once on its new account when told so. */
const makeApp = (options: {
  threads: StoppedThread[];
  stopsAgain?: boolean;
  refuses?: string;
  isOff?: boolean;
  accounts?: ReadonlyArray<Account>;
  preferences?: { sameVendor: boolean; otherVendors: boolean };
}) => {
  const moves: string[] = [];
  let threads = options.threads;
  const isOn = !options.isOff;
  const port: AutopilotPort = {
    emptied: new Map(),
    inLine: new Set(),
    preferences: Effect.succeed(options.preferences ?? { sameVendor: isOn, otherVendors: isOn }),
    stoppedThreads: Effect.sync(() => threads),
    accountsFor: () => Effect.succeed(options.accounts ?? [account("one"), account("two")]),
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
  return { moves, emptied: port.emptied, inLine: port.inLine, look: makeSweep(port) };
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

it.effect("no thread is in line once there is no account to go to, or nothing may move", () =>
  Effect.gen(function* () {
    const options = {
      threads: many(5),
      accounts: [account("one"), account("two")],
      preferences: { sameVendor: true, otherVendors: false },
    };
    const { inLine, look } = makeApp(options);
    yield* look();
    assert.strictEqual(inLine.size, 2);
    options.accounts = [account("one")];
    yield* look();
    assert.strictEqual(inLine.size, 0);
    options.accounts = [account("one"), account("two")];
    yield* look();
    assert.strictEqual(inLine.size, 2);
    options.preferences.sameVendor = false;
    yield* look();
    assert.strictEqual(inLine.size, 0);
  }),
);

const many = (count: number) => Array.from({ length: count }, (_, i) => stopped(`t${i}`, "one"));

it.effect("threads that stop together arrive on the next account a few at a time", () =>
  Effect.gen(function* () {
    const { moves, inLine, look } = makeApp({ threads: many(8) });
    yield* look();
    yield* look();
    assert.strictEqual(moves.length, 3);
    assert.deepEqual([...inLine], ["t3", "t4", "t5", "t6", "t7"]);
    yield* TestClock.adjust("1 minute");
    yield* look();
    assert.strictEqual(moves.length, 6);
    assert.deepEqual([...inLine], ["t6", "t7"]);
  }),
);

it.effect("an account that has little left takes only the threads it has room for", () =>
  Effect.gen(function* () {
    const nearlyFull = {
      ...account("two"),
      windows: [{ usedPercent: 86, resetsAt: 5 * HOUR, minutes: 300 }],
    };
    const later = {
      ...account("three"),
      windows: [{ usedPercent: 10, resetsAt: 6 * HOUR, minutes: 300 }],
    };
    const accounts = [account("one"), nearlyFull, later];
    const { moves, look } = makeApp({ threads: many(4), accounts });
    yield* look();
    assert.deepEqual(
      moves.map((move) => move.split(" -> ")[1]),
      ["two", "two", "three", "three"],
    );
  }),
);

it.effect("a limit without a refill time counts for an hour, not as long as the thread waits", () =>
  Effect.gen(function* () {
    const { emptied, look } = makeApp({ threads: [stopped("a", "one", null)], isOff: true });
    yield* look();
    yield* TestClock.adjust("2 hours");
    yield* look();
    assert.deepEqual([...emptied.values()], [HOUR]);
  }),
);

const other = { ...account("other"), vendor: "beta" };
const threadsOf = (count: number) => ({ threads: many(count) });

it.effect.each([
  { sameVendor: true, otherVendors: false, to: ["two"] },
  { sameVendor: false, otherVendors: false, to: [] },
  { sameVendor: false, otherVendors: true, to: [] },
])("with $sameVendor and $otherVendors, a thread goes to $to", ({ to, ...preferences }) =>
  Effect.gen(function* () {
    const accounts = [account("one"), account("two"), other];
    const { moves, look } = makeApp({ ...threadsOf(1), accounts, preferences });
    yield* look();
    assert.deepEqual(
      moves,
      to.map((id) => `t0: one -> ${id}`),
    );
  }),
);

it.effect("another company never goes before an own account that cannot go by itself", () =>
  Effect.gen(function* () {
    const own = ["one", "two"].map((id) => ({ ...account(id), movesByItself: false }));
    const waits = makeApp({ ...threadsOf(1), accounts: [...own, other] });
    yield* waits.look();
    assert.deepEqual(waits.moves, []);
    const alone = makeApp({ ...threadsOf(1), accounts: [own[0]!, other] });
    yield* alone.look();
    assert.deepEqual(alone.moves, ["t0: one -> other"]);
  }),
);

it.effect("another company never goes before an own account whose room is only set aside", () =>
  Effect.gen(function* () {
    const windows = [{ usedPercent: 86, resetsAt: 5 * HOUR, minutes: 300 }];
    const accounts = [account("one"), { ...account("two"), windows }, other];
    const { moves, look } = makeApp({ ...threadsOf(3), accounts });
    yield* look();
    assert.deepEqual(moves, ["t0: one -> two", "t1: one -> two"]);
  }),
);
