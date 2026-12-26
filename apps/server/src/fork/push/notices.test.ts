import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import type { Note, Notice } from "./contract.ts";
import { withNotices } from "./notices.ts";
import { PushError, type PushPort } from "./port.ts";
import { makeWatch } from "./watch.ts";

const FROZEN: Notice = { id: "n1", title: "The drive “Work” is not answering", body: "Waiting." };
const OFFLINE = Effect.fail(new PushError({ cause: "offline" }));
const PHONE = {
  id: "p1",
  name: "Phone",
  token: "aa",
  app: "com.example.helmline",
  sandbox: false,
  results: false,
  card: null,
};

/** A Mac whose threads say nothing; only the first look finds a change in them. */
function setUp(notices: ReadonlyArray<Notice> = []) {
  const mac = {
    notices,
    said: [] as Array<Note>,
    database: Effect.void as Effect.Effect<void, PushError>,
    apple: Effect.succeed("sent") as Effect.Effect<"sent", PushError>,
  };
  let isFirst = true;
  const port: PushPort = {
    makeTakeChange: () =>
      Effect.sync(() => {
        const answer = isFirst;
        isFirst = false;
        return answer;
      }),
    phones: Effect.succeed([PHONE]),
    moments: Effect.suspend(() => mac.database).pipe(Effect.as([])),
    send: (_, note) =>
      Effect.suspend(() => {
        mac.said.push(note);
        return mac.apple;
      }),
    card: Effect.never,
    showCard: () => Effect.never,
    forget: () => Effect.void,
  };
  return { mac, look: makeWatch(withNotices(port, () => mac.notices)) };
}

it.effect("a notice buzzes once, though nothing happens in any thread", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp();
    yield* look();
    mac.notices = [FROZEN];
    yield* look();
    yield* look();
    assert.deepStrictEqual(mac.said, [{ ...FROZEN, threadId: null }]);
  }),
);

it.effect("one that is there at the start buzzes too", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp([FROZEN]);
    yield* look();
    yield* look();
    assert.lengthOf(mac.said, 1);
  }),
);

it.effect("a look that fails does not lose it", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp();
    yield* look();
    mac.notices = [FROZEN];
    mac.database = OFFLINE;
    yield* Effect.ignore(look());
    mac.database = Effect.void;
    yield* look();
    assert.lengthOf(mac.said, 1);
  }),
);

it.effect("while it is true it is sent until Apple takes it, and not after", () =>
  Effect.gen(function* () {
    const { mac, look } = setUp();
    yield* look();
    mac.notices = [FROZEN];
    mac.apple = OFFLINE;
    yield* look();
    yield* TestClock.adjust("40 minutes");
    yield* look();
    assert.lengthOf(mac.said, 2);
    mac.notices = [];
    yield* TestClock.adjust("1 minute");
    yield* look();
    assert.lengthOf(mac.said, 2);
  }),
);
