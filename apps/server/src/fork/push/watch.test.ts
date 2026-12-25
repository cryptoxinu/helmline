import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { TestClock } from "effect/testing";
import type { Kind, Moment, Note, Phone, ThreadMoment } from "./contract.ts";
import { PushError } from "./port.ts";
import { makeWatch } from "./watch.ts";

const phone = (more: Partial<Phone> = {}): Phone => ({
  id: "p1",
  name: "Phone",
  token: "aa",
  app: "com.example.helmline",
  sandbox: false,
  results: true,
  card: null,
  ...more,
});
const moment = (kind: Kind, id: string = kind): ThreadMoment => ({
  id,
  kind,
  threadId: "t1",
  title: "Fix the login",
});

/** A made-up Mac: what is in `now` is what its threads have to say. */
function setUp(phones: ReadonlyArray<Phone> = [phone()]) {
  const mac = {
    phones,
    now: [] as ReadonlyArray<Moment>,
    said: [] as Array<Note & { readonly to: string }>,
    answer: Effect.succeed("sent") as Effect.Effect<"sent" | "gone", PushError>,
  };
  const look = makeWatch({
    makeTakeChange: () => Effect.succeed(true),
    card: Effect.never,
    showCard: () => Effect.never,
    phones: Effect.sync(() => mac.phones),
    moments: Effect.sync(() => mac.now),
    send: (to, note) =>
      Effect.suspend(() => {
        mac.said.push({ ...note, to: to.id });
        return mac.answer;
      }),
    forget: (gone) =>
      Effect.sync(() => {
        mac.phones = mac.phones.filter(({ id }) => id !== gone.id);
      }),
  });
  const see = (...moments: ReadonlyArray<Moment>) => {
    mac.now = moments;
    return look();
  };
  return { mac, see };
}

it.effect("a question buzzes once, and the next one again", () =>
  Effect.gen(function* () {
    const { mac, see } = setUp();
    yield* see();
    yield* see(moment("question", "q1"));
    yield* see(moment("question", "q1"));
    assert.deepStrictEqual(mac.said, [
      {
        title: "Fix the login",
        body: "Has a question for you",
        threadId: "t1",
        id: "q1",
        to: "p1",
      },
    ]);
    yield* see(moment("question", "q2"));
    assert.lengthOf(mac.said, 2);
  }),
);

it.effect("what was there at the start stays quiet, also when a phone joins later", () =>
  Effect.gen(function* () {
    const { mac, see } = setUp([]);
    yield* see(moment("permission", "old"));
    mac.phones = [phone()];
    yield* see(moment("permission", "old"));
    assert.lengthOf(mac.said, 0);
    yield* see(moment("permission", "old"), moment("question", "new"));
    assert.lengthOf(mac.said, 1);
  }),
);

it.effect("a result counts only when it is still there at the next look", () =>
  Effect.gen(function* () {
    const { mac, see } = setUp();
    yield* see();
    yield* see(moment("finished", "run 1"));
    yield* see();
    assert.lengthOf(mac.said, 0);
    yield* see(moment("finished", "run 2"));
    yield* see(moment("finished", "run 2"));
    yield* see(moment("finished", "run 2"));
    assert.deepStrictEqual(
      mac.said.map(({ body }) => body),
      ["Finished"],
    );
  }),
);

it.effect("a phone may leave results out", () =>
  Effect.gen(function* () {
    const { mac, see } = setUp([phone(), phone({ id: "p2", results: false })]);
    yield* see();
    yield* see(moment("finished"));
    yield* see(moment("finished"));
    yield* see(moment("finished"), moment("failed"));
    yield* see(moment("finished"), moment("failed"));
    assert.deepStrictEqual(
      mac.said.map(({ to, title, body }) => `${to}: ${title}, ${body}`),
      [
        "p1: Fix the login, Finished",
        "p1: Fix the login, Stopped with an error",
        "p2: Fix the login, Stopped with an error",
      ],
    );
  }),
);

it.effect("a phone without the app is forgotten, and a failure stops nobody else", () =>
  Effect.gen(function* () {
    const { mac, see } = setUp([phone(), phone({ id: "p2" })]);
    yield* see();
    mac.answer = Effect.fail(new PushError({ cause: "offline" }));
    yield* see(moment("question", "q1"));
    assert.lengthOf(mac.said, 2);
    mac.answer = Effect.succeed("gone");
    yield* see(moment("question", "q2"));
    assert.lengthOf(mac.phones, 0);
  }),
);

it.effect("what Apple did not take goes again while it still matters", () =>
  Effect.gen(function* () {
    const { mac, see } = setUp();
    yield* see();
    mac.answer = Effect.fail(new PushError({ cause: "offline" }));
    yield* see(moment("question", "q1"));
    yield* see(moment("question", "q1"));
    assert.lengthOf(mac.said, 1);
    yield* TestClock.adjust("30 seconds");
    mac.answer = Effect.succeed("sent");
    yield* see(moment("question", "q1"));
    assert.lengthOf(mac.said, 2);
    yield* TestClock.adjust("30 seconds");
    yield* see(moment("question", "q1"));
    assert.lengthOf(mac.said, 2);
  }),
);

it.effect("what was answered meanwhile, or is ten minutes old, stays quiet", () =>
  Effect.gen(function* () {
    const { mac, see } = setUp();
    yield* see();
    mac.answer = Effect.fail(new PushError({ cause: "offline" }));
    yield* see(moment("question", "q1"));
    yield* TestClock.adjust("30 seconds");
    yield* see();
    assert.lengthOf(mac.said, 1);
    yield* see(moment("question", "q2"));
    yield* TestClock.adjust("10 minutes");
    yield* see(moment("question", "q2"));
    assert.lengthOf(mac.said, 2);
  }),
);

it.effect("a plan waits for the person, so it buzzes like a question", () =>
  Effect.gen(function* () {
    const { mac, see } = setUp([phone({ results: false })]);
    yield* see();
    yield* see(moment("plan", "p"));
    yield* see(moment("plan", "p"));
    assert.deepStrictEqual(
      mac.said.map(({ body }) => body),
      ["Has a plan ready"],
    );
  }),
);
