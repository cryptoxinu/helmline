import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { ask } from "./listing.ts";

/** @returns what is known at once, and what is known when the process ended */
const answersOf = Effect.fnUntraced(function* (drive: string, command?: string) {
  const ended = yield* Deferred.make<void>();
  const answer = yield* ask(drive, {
    ...(command === undefined ? {} : { command }),
    onEnd: () => Deferred.doneUnsafe(ended, Effect.void),
  });
  const atOnce = answer();
  yield* Deferred.await(ended);
  return [atOnce, answer()];
});

const script = Effect.fnUntraced(function* (text: string) {
  const files = yield* FileSystem.FileSystem;
  const file = (yield* Path.Path).join(yield* files.makeTempDirectoryScoped(), "ls");
  yield* files.writeFileString(file, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  return file;
});

it.live("a folder answers; one that is not there, or cannot be asked, says nothing", () =>
  Effect.gen(function* () {
    assert.deepStrictEqual(yield* answersOf("/"), [null, "fine"]);
    assert.deepStrictEqual(yield* answersOf("/no such folder"), [null, "unknown"]);
    assert.deepStrictEqual(yield* answersOf("/", "/no such command"), [null, "unknown"]);
  }),
);

it.live("a call that the system gave up on is told apart", () =>
  Effect.gen(function* () {
    const broken = yield* script('echo "ls: $2: Interrupted system call" >&2; exit 1');
    assert.deepStrictEqual(yield* answersOf("/Volumes/Work", broken), [null, "interrupted"]);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
