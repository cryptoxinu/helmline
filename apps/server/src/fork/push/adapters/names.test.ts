import { assert, it } from "@effect/vitest";
import { CommandId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import { isFromMessage, makeNamed } from "./names.ts";

const ID = ThreadId.make("thread:1");

function setUp(message: string, titleRenamed = false) {
  const mac = { reads: 0, isDown: false };
  const named = makeNamed({
    getThreadRecords: () =>
      Effect.suspend(() => {
        mac.reads += 1;
        return mac.isDown
          ? Effect.fail("down")
          : Effect.succeed({ thread: { titleRenamed }, messages: [{ text: message }] });
      }),
  } as never);
  const nameOf = (title: string, more: object = {}) =>
    named({ id: ID, title, ...more } as never).pipe(Effect.map((thread) => thread.title));
  return { mac, nameOf };
}

it.each([
  ["rm -rf build", "rm  -rf\nbuild", true],
  [
    "Deploy with the key that is in the notes of the...",
    "deploy with the key that is in the notes of the team",
    true,
  ],
  ["Look at app.ts please", "Look at [app.ts](/work/app.ts) please", true],
  ["Fix the login", "People cannot sign in since Monday", false],
])("%s from %s: %s", (title, message, expected) => {
  assert.strictEqual(isFromMessage(title, message), expected);
});

it.effect("a title made from the person's message does not leave this Mac", () =>
  Effect.gen(function* () {
    const { mac, nameOf } = setUp("rm -rf build");
    assert.strictEqual(yield* nameOf("rm -rf build"), "New thread");
    assert.strictEqual(yield* nameOf("Clean the build"), "Clean the build");
    assert.strictEqual(yield* nameOf("Clean the build"), "Clean the build");
    assert.strictEqual(mac.reads, 2);
    const titleRegeneration = { requestId: CommandId.make("c"), startedAt: DateTime.nowUnsafe() };
    assert.strictEqual(yield* nameOf("Clean the build", { titleRegeneration }), "New thread");
  }),
);

it.effect("a title that the person chose is theirs to show", () =>
  Effect.gen(function* () {
    const { nameOf } = setUp("Release", true);
    assert.strictEqual(yield* nameOf("Release"), "Release");
  }),
);

it.effect("a title that cannot be checked waits for the next look", () =>
  Effect.gen(function* () {
    const { mac, nameOf } = setUp("hello");
    mac.isDown = true;
    assert.strictEqual(yield* nameOf("Greet"), "New thread");
    mac.isDown = false;
    assert.strictEqual(yield* nameOf("Greet"), "Greet");
  }),
);
