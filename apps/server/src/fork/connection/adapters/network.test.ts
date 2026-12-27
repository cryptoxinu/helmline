import { assert, it } from "@effect/vitest";
import { CommandId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import * as EffectOutbox from "../../../orchestration-v2/EffectOutbox.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import type { ConnectionError } from "../port.ts";
import { makeWatch } from "../watch.ts";
import { anyFound, makePort } from "./network.ts";

const THREAD = ThreadId.make("thread:connection");
const layer = McpToolkitSupport.makeMcpTestBaseLayer({
  prefix: "connection-",
  name: "connection",
  adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([]),
});

/** A turn that just ended this way, and its try in a minute. */
const waiting = Effect.fnUntraced(function* (runStatus: "failed" | "cancelled") {
  const sql = yield* SqlClient.SqlClient;
  const outbox = yield* EffectOutbox.EffectOutboxV2;
  const now = yield* DateTime.now;
  const iso = DateTime.formatIso(now);
  yield* sql`PRAGMA foreign_keys = OFF`;
  yield* sql`
    INSERT INTO orchestration_v2_projection_runs (run_id, thread_id, ordinal, status,
      provider, provider_instance_id, requested_at, completed_at, payload_json)
    VALUES ('run', ${THREAD}, 1, ${runStatus}, 'claudeAgent', 'claudeAgent', ${iso}, ${iso}, '{}')`;
  yield* outbox.enqueue([
    {
      id: "try",
      commandId: CommandId.make("try"),
      threadId: THREAD,
      request: { type: "provider-runtime.continue", sourceRunId: RunId.make("run") },
      availableAt: DateTime.add(now, { minutes: 1 }),
    },
  ]);
  return outbox;
});

const claim = (outbox: EffectOutbox.EffectOutboxV2["Service"]) =>
  outbox.claimNext({ workerId: "test" }).pipe(Effect.map(Option.isSome));

/** Twenty seconds at a time, as the scheduler does; tells whether the try went ahead. */
const pass = Effect.fnUntraced(function* (
  look: Effect.Effect<void, ConnectionError>,
  outbox: EffectOutbox.EffectOutboxV2["Service"],
  minutes: number,
) {
  for (let at = 0; at < minutes * 3; at += 1) {
    yield* look;
    yield* TestClock.adjust("20 seconds");
    if (yield* claim(outbox)) return true;
  }
  return false;
});

it.effect("a try waits out hours without a network, and goes ahead soon after", () =>
  Effect.gen(function* () {
    let online = false;
    const outbox = yield* waiting("failed");
    const watch = makeWatch(yield* makePort(Effect.sync(() => online)));
    const look = Effect.suspend(() => watch());
    assert.isFalse(yield* pass(look, outbox, 5 * 60));
    online = true;
    assert.isTrue(yield* pass(look, outbox, 2));
  }).pipe(Effect.provide(layer)),
);

it.effect("after a day it goes ahead, whatever the network seems to be", () =>
  Effect.gen(function* () {
    const outbox = yield* waiting("failed");
    const watch = makeWatch(yield* makePort(Effect.succeed(false)));
    const look = Effect.suspend(() => watch());
    assert.isFalse(yield* pass(look, outbox, 23 * 60));
    assert.isTrue(yield* pass(look, outbox, 62));
  }).pipe(Effect.provide(layer)),
);

it.effect("what a restart cut off is not put off", () =>
  Effect.gen(function* () {
    const outbox = yield* waiting("cancelled");
    const watch = makeWatch(yield* makePort(Effect.succeed(false)));
    assert.isTrue(
      yield* pass(
        Effect.suspend(() => watch()),
        outbox,
        2,
      ),
    );
  }).pipe(Effect.provide(layer)),
);

it.effect("one name that is found is enough, and none means no network", () =>
  Effect.gen(function* () {
    const only = (found: string) => (host: string) =>
      host === found ? Promise.resolve({}) : Promise.reject(new Error("ENOTFOUND"));
    assert.isTrue(yield* anyFound(only("chatgpt.com")));
    assert.isFalse(yield* anyFound(only("nowhere")));
  }),
);
