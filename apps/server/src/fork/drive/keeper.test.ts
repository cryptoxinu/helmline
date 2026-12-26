import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import type { Answer } from "./contract.ts";
import { makeKeeper } from "./keeper.ts";
import { DriveError } from "./port.ts";

const WORK = "/Volumes/Work";

/** A made-up computer: `says` is what its drives answer from now on, also to what was asked before. */
function setUp(folders: ReadonlyArray<string> = [`${WORK}/app`]) {
  const mac = {
    folders: Effect.succeed(folders) as Effect.Effect<ReadonlyArray<string>, DriveError>,
    says: "fine" as Answer | null,
    asked: [] as Array<string>,
  };
  const { look, notices } = makeKeeper({
    folders: Effect.suspend(() => mac.folders),
    ask: (drive) =>
      Effect.sync(() => {
        mac.asked.push(drive);
        // A question that was answered stays answered.
        let answer: Answer | null = null;
        return () => (answer ??= mac.says);
      }),
  });
  const looks = (count: number) =>
    Effect.replicateEffect(Effect.andThen(TestClock.adjust("5 seconds"), look()), count);
  const titles = () => notices().map(({ title }) => title);
  return { mac, looks, titles };
}

it.effect("a drive that answers is asked twice a minute and is no news", () =>
  Effect.gen(function* () {
    const { mac, looks, titles } = setUp();
    yield* looks(13);
    assert.deepStrictEqual(mac.asked, [WORK, WORK, WORK]);
    assert.isEmpty(titles());
  }),
);

it.effect("a silent one is news within a minute, and no second process waits for it", () =>
  Effect.gen(function* () {
    const { mac, looks, titles } = setUp();
    yield* looks(1);
    mac.says = null;
    yield* looks(12);
    assert.deepStrictEqual(titles(), ["The drive “Work” is not answering"]);
    const { length } = mac.asked;
    yield* looks(100);
    assert.lengthOf(mac.asked, length);
    mac.says = "fine";
    yield* looks(1);
    assert.deepStrictEqual(titles(), ["The drive “Work” is back"]);
  }),
);

it.effect("one late answer is no news", () =>
  Effect.gen(function* () {
    const { mac, looks, titles } = setUp();
    mac.says = null;
    yield* looks(5);
    mac.says = "fine";
    yield* looks(3);
    assert.isEmpty(titles());
  }),
);

it.effect(
  "calls that the system gives up on count as silence, also when the hang ends with one",
  () =>
    Effect.gen(function* () {
      const { mac, looks, titles } = setUp();
      mac.says = "interrupted";
      yield* looks(1);
      assert.isEmpty(titles());
      yield* looks(2);
      assert.deepStrictEqual(titles(), ["The drive “Work” is not answering"]);
      mac.says = "fine";
      yield* looks(2);
      assert.deepStrictEqual(titles(), ["The drive “Work” is back"]);
    }),
);

it.effect("a frozen drive that disappears is not back", () =>
  Effect.gen(function* () {
    const { mac, looks, titles } = setUp();
    mac.says = "unknown";
    yield* looks(13);
    assert.isEmpty(titles());
    mac.says = "interrupted";
    yield* looks(8);
    mac.says = "unknown";
    yield* looks(2);
    assert.deepStrictEqual(titles(), ["The drive “Work” is not answering"]);
    // Asked twice a minute, as any other.
    const { length } = mac.asked;
    yield* looks(12);
    assert.isAtMost(mac.asked.length - length, 2);
    mac.says = "fine";
    yield* looks(7);
    assert.deepStrictEqual(titles(), ["The drive “Work” is back"]);
  }),
);

it.effect("a drive no project is on any more is let go, but not while it hangs", () =>
  Effect.gen(function* () {
    const { mac, looks, titles } = setUp();
    mac.says = null;
    yield* looks(8);
    mac.folders = Effect.succeed([]);
    yield* looks(13);
    assert.lengthOf(titles(), 1);
    mac.says = "fine";
    yield* looks(13);
    const { length } = mac.asked;
    yield* looks(13);
    assert.lengthOf(mac.asked, length);
  }),
);

it.effect("without the list of projects the known drives are still watched", () =>
  Effect.gen(function* () {
    const { mac, looks, titles } = setUp();
    yield* looks(1);
    mac.folders = Effect.fail(new DriveError({ cause: "locked" }));
    mac.says = null;
    yield* looks(25);
    assert.lengthOf(titles(), 1);
  }),
);

it.effect("the hours that the Mac slept are no silence", () =>
  Effect.gen(function* () {
    const { mac, looks, titles } = setUp();
    mac.says = null;
    yield* looks(1);
    yield* TestClock.adjust("8 hours");
    yield* looks(3);
    mac.says = "fine";
    yield* looks(2);
    assert.isEmpty(titles());
  }),
);
