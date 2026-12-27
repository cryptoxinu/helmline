import type { InternetAccess } from "@t3tools/fork-core/internet";
import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import { makeKeeper } from "./keeper.ts";
import { type Door, InternetError } from "./port.ts";

const HOUR = 3_600_000;
const offline = Effect.fail(new InternetError({ cause: "offline" }));

/** A made-up Mac, and what was done to its door. */
function setUp(access: InternetAccess, door: Door = { isOpen: false, blockedBy: null }) {
  const mac = { access, door, done: [] as Array<string>, isBroken: false, isFull: false };
  const move = (isOpen: boolean) =>
    Effect.suspend(() => {
      mac.done.push(isOpen ? "open" : "close");
      if (mac.isBroken) return offline;
      mac.door = { ...mac.door, isOpen };
      return Effect.void;
    });
  const look = makeKeeper({
    access: Effect.sync(() => mac.access),
    save: (change) =>
      Effect.suspend(() => {
        if (mac.isFull) return offline;
        mac.access = { ...mac.access, ...change };
        return Effect.void;
      }),
    door: Effect.sync(() => mac.door),
    open: move(true),
    close: move(false),
  });
  return { mac, look };
}

const OFF: InternetAccess = { until: null, state: "closed" };

it.effect("opens when asked and shuts itself when the time is over", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(OFF);
    yield* look();
    assert.deepStrictEqual(mac.done, []);
    mac.access = { ...mac.access, until: (yield* Clock.currentTimeMillis) + HOUR };
    yield* look();
    assert.strictEqual(mac.access.state, "open");
    yield* TestClock.adjust("59 minutes");
    yield* look();
    assert.deepStrictEqual(mac.done, ["open"]);
    yield* TestClock.adjust("1 minute");
    yield* look();
    assert.deepStrictEqual(mac.done, ["open", "close"]);
    assert.deepStrictEqual(mac.access, OFF);
  }),
);

it.effect("shuts a door that was left open while the app was not running", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp({ until: null, state: "open" }, { isOpen: true, blockedBy: null });
    yield* look();
    assert.deepStrictEqual(mac.done, ["close"]);
    assert.deepStrictEqual(mac.access, OFF);
  }),
);

it.effect("says that the door is shut as soon as that can be saved, and then rests", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp({ until: null, state: "failed" });
    mac.isFull = true;
    yield* Effect.flip(look());
    mac.isFull = false;
    yield* TestClock.adjust("15 seconds");
    yield* look();
    assert.deepStrictEqual(mac.access, OFF);
    mac.door = { isOpen: true, blockedBy: null };
    yield* TestClock.adjust("1 hour");
    yield* look();
    assert.deepStrictEqual(mac.done, []);
  }),
);

it.effect("keeps trying to shut a door, and never takes it for shut", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(OFF, { isOpen: true, blockedBy: null });
    mac.isBroken = true;
    yield* look();
    assert.strictEqual(mac.access.state, "failed");
    yield* TestClock.adjust("15 seconds");
    yield* look();
    assert.deepStrictEqual(mac.done, ["close", "close"]);
    mac.isBroken = false;
    yield* TestClock.adjust("15 seconds");
    yield* look();
    assert.isFalse(mac.door.isOpen);
    assert.deepStrictEqual(mac.access, OFF);
    yield* TestClock.adjust("1 hour");
    yield* look();
    assert.lengthOf(mac.done, 3);
  }),
);

it.effect("does not open an address that another app shares, and leaves it when one joins", () =>
  Effect.gen(function* () {
    const until = (yield* Clock.currentTimeMillis) + HOUR;
    const { mac, look } = setUp({ until, state: "closed" }, { isOpen: false, blockedBy: "shared" });
    yield* look();
    assert.deepStrictEqual(mac.done, []);
    assert.strictEqual(mac.access.state, "shared");
    mac.door = { isOpen: false, blockedBy: null };
    yield* TestClock.adjust("15 seconds");
    yield* look();
    assert.strictEqual(mac.access.state, "open");
    mac.door = { isOpen: true, blockedBy: "shared" };
    yield* TestClock.adjust("1 minute");
    yield* look();
    assert.deepStrictEqual(mac.done, ["open", "close"]);
    assert.strictEqual(mac.access.state, "shared");
  }),
);

it.effect("opens again after Tailscale forgot it, and says so when it cannot", () =>
  Effect.gen(function* () {
    const until = (yield* Clock.currentTimeMillis) + HOUR;
    const { mac, look } = setUp({ until, state: "closed" });
    yield* look();
    mac.door = { isOpen: false, blockedBy: null };
    mac.isBroken = true;
    yield* TestClock.adjust("1 minute");
    yield* look();
    assert.strictEqual(mac.access.state, "failed");
    mac.isBroken = false;
    yield* TestClock.adjust("15 seconds");
    yield* look();
    assert.strictEqual(mac.access.state, "open");
  }),
);

it.effect("stays open for a week at most", () =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const { mac, look } = setUp({ until: now + 1000 * HOUR, state: "closed" });
    yield* look();
    assert.strictEqual(mac.access.until, now + 7 * 24 * HOUR);
  }),
);

it.effect("a Mac without Tailscale stays plainly off", () =>
  Effect.gen(function* () {
    const saved: Array<unknown> = [];
    const look = makeKeeper({
      access: Effect.succeed(OFF),
      save: (change) => Effect.sync(() => saved.push(change)),
      door: offline,
      open: offline,
      close: offline,
    });
    yield* look();
    assert.lengthOf(saved, 0);
  }),
);
