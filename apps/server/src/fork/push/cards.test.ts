import { type Card, type CardPhase, makeCard } from "@t3tools/fork-core/card";
import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import { makeCards } from "./cards.ts";
import type { Phone } from "./contract.ts";
import { PushError } from "./port.ts";

const phone = (card: string | null = null): Phone => ({
  id: "p1",
  name: "Phone",
  token: "aa",
  app: "com.example.helmline",
  sandbox: false,
  results: true,
  card,
});

/** A made-up Mac with one thread, and what each card was made to show. */
function setUp(...phones: ReadonlyArray<Phone>) {
  const mac = {
    phones,
    phase: "running" as CardPhase | null,
    read: 0,
    changed: true,
    shown: [] as Array<string>,
    answer: Effect.succeed("sent") as Effect.Effect<"sent" | "gone", PushError>,
  };
  const inWords = (card: Card | null) =>
    card === null ? "end" : (card.activities[0]?.phase ?? "empty");
  const look = makeCards({
    makeTakeChange: () => Effect.sync(() => mac.changed),
    phones: Effect.sync(() => mac.phones),
    moments: Effect.never,
    send: () => Effect.never,
    forget: () => Effect.never,
    card: Effect.gen(function* () {
      mac.read += 1;
      const now = yield* Clock.currentTimeMillis;
      const thread = { environmentId: "mac", threadId: "t1", title: "Fix the login" };
      const { phase } = mac;
      const threads = phase === null ? [] : [{ ...thread, project: null, phase, at: 0 }];
      return makeCard("App", threads, now);
    }),
    showCard: ({ card: address }, card, isNews) =>
      Effect.suspend(() => {
        mac.shown.push(`${address}: ${inWords(card)}${isNews ? "" : " again"}`);
        return mac.answer;
      }),
  });
  return { mac, look };
}

it.effect("a card changes with its thread, and only then", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(phone("c1"), phone());
    yield* look();
    yield* look();
    mac.phase = "waiting_for_input";
    yield* look();
    assert.deepStrictEqual(mac.shown, ["c1: running", "c1: waiting_for_input"]);
  }),
);

it.effect("long work is said again before iOS greys the card out", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(phone("c1"));
    yield* look();
    mac.changed = false;
    yield* TestClock.adjust("5 minutes");
    yield* look();
    assert.lengthOf(mac.shown, 1);
    yield* TestClock.adjust("4 minutes");
    yield* look();
    assert.deepStrictEqual(mac.shown, ["c1: running", "c1: running again"]);
  }),
);

it.effect("a card that is ahead of this Mac waits for the work to arrive", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(phone("c1"));
    mac.phase = null;
    yield* look();
    assert.lengthOf(mac.shown, 0);
    mac.phase = "running";
    yield* look();
    assert.deepStrictEqual(mac.shown, ["c1: running"]);
  }),
);

it.effect("a card whose work never arrives goes away", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(phone("c1"));
    mac.phase = null;
    yield* look();
    yield* TestClock.adjust("5 minutes");
    yield* look();
    assert.deepStrictEqual(mac.shown, ["c1: end"]);
    yield* TestClock.adjust("5 minutes");
    yield* look();
    // Nothing is read for a card that is over.
    assert.strictEqual(mac.read, 2);
  }),
);

it.effect("the card stays a while after the work, then goes for good", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(phone("c1"));
    yield* look();
    mac.phase = "completed";
    yield* look();
    yield* TestClock.adjust("2 minutes");
    yield* look();
    mac.phase = "running";
    yield* look();
    mac.phase = null;
    yield* look();
    yield* TestClock.adjust("6 minutes");
    yield* look();
    mac.phase = "running";
    yield* look();
    assert.deepStrictEqual(mac.shown, [
      "c1: running",
      "c1: completed",
      "c1: running",
      "c1: empty",
      "c1: end",
    ]);
  }),
);

it.effect("a card that is no longer there is left alone until the phone has a new one", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(phone("c1"));
    mac.answer = Effect.succeed("gone");
    yield* look();
    mac.phase = "failed";
    yield* look();
    assert.lengthOf(mac.shown, 1);
    mac.answer = Effect.succeed("sent");
    mac.phase = "running";
    mac.phones = [phone("c2")];
    yield* look();
    assert.deepStrictEqual(mac.shown, ["c1: running", "c2: running"]);
  }),
);

it.effect("a card that could not be changed is tried again", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp(phone("c1"));
    mac.answer = Effect.fail(new PushError({ cause: "offline" }));
    yield* look();
    mac.answer = Effect.succeed("sent");
    mac.changed = false;
    yield* look();
    assert.lengthOf(mac.shown, 1);
    yield* TestClock.adjust("1 minute");
    yield* look();
    assert.lengthOf(mac.shown, 2);
  }),
);
