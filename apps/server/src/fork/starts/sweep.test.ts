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
    // A turn that was ended no longer shows "Starting".
    starting: Effect.sync(() => starts().filter(({ attemptId }) => !ended.includes(attemptId))),
    end: ({ attemptId }) =>
      fails()
        ? Effect.fail(new StartsError({ cause: "locked" }))
        : Effect.sync(() => void ended.push(attemptId)),
  });
  /** The app looks all the time while the Mac is awake. */
  const after = (minutes: number) =>
    TestClock.adjust("30 seconds").pipe(
      Effect.andThen(look()),
      Effect.repeat({ times: minutes * 2 - 1 }),
    );
  const asleep = (minutes: number) =>
    TestClock.adjust(`${minutes} minutes`).pipe(Effect.andThen(look()));
  return { ended, look, after, asleep };
};

it.effect("a slow start has 20 minutes, one that nothing works on two", () =>
  Effect.gen(function* () {
    const { ended, look, after } = watch(() => [
      start({ attemptId: "slow" }),
      start({ attemptId: "lost", hasWork: false }),
    ]);
    yield* look();
    yield* after(1);
    assert.deepEqual(ended, []);
    yield* after(1);
    assert.deepEqual(ended, ["lost"]);
    yield* after(18);
    assert.deepEqual(ended, ["lost", "slow"]);
  }),
);

it.effect("a new attempt of a turn has its own time", () =>
  Effect.gen(function* () {
    let attemptId = "first";
    const { ended, look, after } = watch(() => [start({ attemptId })]);
    yield* look();
    yield* after(19);
    attemptId = "second";
    yield* after(1);
    yield* after(19);
    assert.deepEqual(ended, []);
    yield* after(1);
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
    yield* after(2);
    assert.deepEqual(ended, []);
    isLocked = false;
    yield* after(1);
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
    yield* after(2);
    assert.deepEqual(ended, []);
    isLocked = false;
    yield* after(1);
    assert.deepEqual(ended, ["attempt"]);
    yield* after(1);
    assert.deepEqual(ended, ["attempt"]);
  }),
);

it.effect("the time that the Mac sleeps does not count", () =>
  Effect.gen(function* () {
    const { ended, look, after, asleep } = watch(() => [
      start({ attemptId: "slow" }),
      start({ attemptId: "lost", hasWork: false }),
    ]);
    yield* look();
    yield* asleep(45);
    assert.deepEqual(ended, []);
    yield* after(2);
    assert.deepEqual(ended, ["lost"]);
  }),
);
