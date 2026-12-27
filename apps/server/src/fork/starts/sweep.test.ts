import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import type { Start } from "./contract.ts";
import { StartsError } from "./port.ts";
import { makeSweep } from "./sweep.ts";

const start = (change: Partial<Start> = {}): Start => ({
  threadId: "thread",
  runId: "run",
  attemptId: "attempt",
  rootNodeId: "node",
  hasWork: true,
  behind: null,
  ...change,
});

const watch = (starts: () => ReadonlyArray<Start>, fails: () => boolean = () => false) => {
  const ended: Array<string> = [];
  const look = makeSweep({
    starting: Effect.sync(starts),
    end: ({ attemptId }) =>
      fails()
        ? Effect.fail(new StartsError({ cause: "locked" }))
        : Effect.sync(() => void ended.push(attemptId)),
  });
  const after = (time: "1 minute" | "2 minutes" | "18 minutes" | "19 minutes") =>
    TestClock.adjust(time).pipe(Effect.andThen(look()));
  return { ended, look, after };
};

it.effect("a slow start has 20 minutes, one that nothing works on two", () =>
  Effect.gen(function* () {
    const { ended, look, after } = watch(() => [
      start({ attemptId: "slow" }),
      start({ attemptId: "lost", hasWork: false }),
    ]);
    yield* look();
    yield* after("1 minute");
    assert.deepEqual(ended, []);
    yield* after("1 minute");
    assert.deepEqual(ended, ["lost"]);
    yield* after("18 minutes");
    assert.sameMembers(ended.slice(1), ["slow", "lost"]);
  }),
);

it.effect("a new attempt of a turn has its own time", () =>
  Effect.gen(function* () {
    let attemptId = "first";
    const { ended, look, after } = watch(() => [start({ attemptId })]);
    yield* look();
    yield* after("19 minutes");
    attemptId = "second";
    yield* after("1 minute");
    yield* after("19 minutes");
    assert.deepEqual(ended, []);
    yield* after("1 minute");
    assert.deepEqual(ended, ["second"]);
  }),
);

it.effect("what could not be ended is tried again", () =>
  Effect.gen(function* () {
    let isLocked = true;
    const { ended, look, after } = watch(
      () => [start({ hasWork: false })],
      () => isLocked,
    );
    yield* look();
    yield* after("2 minutes");
    assert.deepEqual(ended, []);
    isLocked = false;
    yield* after("1 minute");
    assert.deepEqual(ended, ["attempt"]);
  }),
);

it.effect("a turn that ended while its work could not be stopped is not forgotten", () =>
  Effect.gen(function* () {
    let isLocked = true;
    // The turn itself is marked as failed first, and then no longer shows as starting.
    const { ended, look, after } = watch(
      () => (isLocked ? [start({ hasWork: false })] : []),
      () => isLocked,
    );
    yield* look();
    yield* after("2 minutes");
    assert.deepEqual(ended, []);
    isLocked = false;
    yield* after("1 minute");
    assert.deepEqual(ended, ["attempt"]);
    yield* after("1 minute");
    assert.deepEqual(ended, ["attempt"]);
  }),
);
