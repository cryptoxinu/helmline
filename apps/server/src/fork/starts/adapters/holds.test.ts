import { assert, it } from "@effect/vitest";
import {
  ProviderThreadId,
  RunAttemptId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import * as DelegateLaunches from "../../../orchestration-v2/DelegateLaunches.ts";
import * as ProviderInstanceRegistry from "../../../provider/ProviderInstanceRegistry.ts";

const ACCOUNT = ProviderInstanceId.make("codex");
const PARENT = ThreadId.make("parent");

const instance = {
  instanceId: ACCOUNT,
  driverKind: ProviderDriverKind.make("codex"),
  snapshot: { getSnapshot: Effect.succeed({ models: [] }) },
} as unknown as ProviderInstance;

const layerInstances = Layer.effect(
  ProviderInstanceRegistry.ProviderInstanceRegistry,
  Effect.map(ProviderInstanceRegistry.ProviderInstanceRegistry, (registry) => ({
    ...registry,
    getInstance: (id: ProviderInstanceId) => Effect.succeed(id === ACCOUNT ? instance : undefined),
    listInstances: Effect.succeed([instance]),
  })),
).pipe(Layer.provide(ProviderInstanceRegistry.layerEmpty));

const layer = DelegateLaunches.layer.pipe(Layer.provide(layerInstances));

/** The account refuses a turn: used up until the reset, or only busy for now. */
const refuse = (failure: { readonly resetInDays: number } | "busy") =>
  Effect.gen(function* () {
    const launches = yield* DelegateLaunches.DelegateLaunches;
    const now = yield* DateTime.now;
    const isBusy = failure === "busy";
    yield* launches.observe(
      ACCOUNT,
      {
        id: TurnItemId.make("refusal"),
        providerThreadId: ProviderThreadId.make("provider-thread"),
        startedAt: now,
        updatedAt: now,
        status: "failed",
        failure: {
          class: isBusy ? "transport_error" : "usage_limit",
          code: isBusy ? "429" : "usageLimitExceeded",
          message: isBusy ? "429 Too Many Requests" : "You've hit your usage limit.",
          retryable: isBusy,
          resetAt: isBusy
            ? null
            : DateTime.formatIso(DateTime.add(now, { days: failure.resetInDays })),
        },
      },
      { timedRetries: new Map<string, number>() },
    );
  });

const slot = { capacity: 4, release: Effect.void };

/** A helper that asks for its turn and, once let in, starts and is never heard of again. */
const helper = (name: string, started: Array<string>) =>
  Effect.gen(function* () {
    const launches = yield* DelegateLaunches.DelegateLaunches;
    const admission = yield* launches.acquire(ACCOUNT, PARENT, RunAttemptId.make(name), slot);
    while (!(yield* admission.valid)) yield* admission.retry;
    started.push(name);
    return yield* Effect.never;
  }).pipe(Effect.scoped, Effect.forkScoped);

/** In steps, as the account's row looks again after each wait. */
const minutes = (count: number) =>
  Effect.forEach(Array.from({ length: count }), () => TestClock.adjust("1 minute"), {
    discard: true,
  });

it.effect("one helper asks an account that is out for days after a minute, the others wait", () =>
  Effect.gen(function* () {
    const started: Array<string> = [];
    yield* refuse({ resetInDays: 3 });
    for (const name of ["first", "second", "third"]) yield* helper(name, started);
    yield* TestClock.adjust("59 seconds");
    assert.deepEqual(started, []);
    yield* TestClock.adjust("2 seconds");
    assert.deepEqual(started, ["first"]);
    // It never answers, so upstream's own limit for an account in trouble keeps the others back.
    yield* minutes(10);
    assert.deepEqual(started, ["first"]);
  }).pipe(Effect.provide(layer)),
);

it.effect("when the account refuses again, the next one asks, one at a time", () =>
  Effect.gen(function* () {
    const launches = yield* DelegateLaunches.DelegateLaunches;
    const started: Array<string> = [];
    yield* refuse({ resetInDays: 3 });
    for (const name of ["first", "second", "third"]) yield* helper(name, started);
    yield* TestClock.adjust("1 second");
    yield* minutes(1);
    for (const name of ["first", "second"]) {
      assert.equal(started.at(-1), name);
      yield* refuse({ resetInDays: 3 });
      yield* launches.finish(RunAttemptId.make(name), false);
      yield* TestClock.adjust("1 minute");
    }
    assert.deepEqual(started, ["first", "second", "third"]);
  }).pipe(Effect.provide(layer)),
);

it.effect("an account that is only busy keeps upstream's spacing", () =>
  Effect.gen(function* () {
    const started: Array<string> = [];
    yield* refuse("busy");
    for (const name of ["first", "second"]) yield* helper(name, started);
    yield* minutes(10);
    assert.deepEqual(started, ["first"]);
  }).pipe(Effect.provide(layer)),
);
