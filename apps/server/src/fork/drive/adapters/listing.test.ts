import { assert, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";
import { ask } from "./listing.ts";

const soon = { schedule: Schedule.spaced("20 millis"), times: 250 };

/** Waits for the process, as the keeper does by looking again. */
const answerOf = Effect.fnUntraced(function* (drive: string, command?: string) {
  const answer = yield* ask(drive, command);
  return yield* Effect.suspend(() => {
    const said = answer();
    return said === null ? Effect.fail("silent") : Effect.succeed(said);
  }).pipe(Effect.retry(soon));
});

const script = Effect.fnUntraced(function* (text: string) {
  const files = yield* FileSystem.FileSystem;
  const file = (yield* Path.Path).join(yield* files.makeTempDirectoryScoped(), "ls");
  yield* files.writeFileString(file, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  return file;
});

it.live("a folder answers, and so does one that is not there", () =>
  Effect.gen(function* () {
    assert.strictEqual(yield* answerOf("/"), "fine");
    assert.strictEqual(yield* answerOf("/no such folder"), "fine");
    assert.strictEqual(yield* answerOf("/", "/no such command"), "fine");
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a call that the system gave up on is told apart", () =>
  Effect.gen(function* () {
    const broken = yield* script('echo "ls: $2: Interrupted system call" >&2; exit 1');
    assert.strictEqual(yield* answerOf("/Volumes/Work", broken), "interrupted");
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a process that hangs leaves the question open", () =>
  Effect.gen(function* () {
    const hanging = yield* script("exec sleep 2");
    const answer = yield* ask("/", hanging);
    yield* Effect.sleep("300 millis");
    assert.isNull(answer());
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
