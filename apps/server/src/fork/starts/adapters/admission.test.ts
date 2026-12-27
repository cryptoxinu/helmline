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
import { acquireInTime } from "./admission.ts";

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
const helper = (name: string, started: Array<string>, bounded = true) =>
  Effect.gen(function* () {
    const launches = yield* DelegateLaunches.DelegateLaunches;
    const request = [ACCOUNT, PARENT, RunAttemptId.make(name), slot] as const;
    const admission = yield* bounded
      ? acquireInTime(launches, ...request)
      : launches.acquire(...request);
    while (!(yield* admission.valid)) yield* admission.retry;
    started.push(name);
    return yield* Effect.never;
  }).pipe(Effect.scoped, Effect.forkScoped);

it.effect("a helper on an account that is out for days asks the provider after a minute", () =>
  Effect.gen(function* () {
    const started: Array<string> = [];
    yield* refuse({ resetInDays: 3 });
    yield* helper("upstream", started, false);
    yield* helper("ours", started);
    yield* TestClock.adjust("59 seconds");
    assert.deepEqual(started, []);
    yield* TestClock.adjust("2 seconds");
    assert.deepEqual(started, ["ours"]);
    // Once this one starts too, upstream has a limit of its own and ours can go.
    yield* TestClock.adjust("18 hours");
    assert.deepEqual(started, ["ours"]);
  }).pipe(Effect.provide(layer)),
);

it.effect("a helper that never answers does not keep the account's other helpers waiting", () =>
  Effect.gen(function* () {
    const started: Array<string> = [];
    yield* refuse("busy");
    yield* helper("silent", started);
    yield* helper("next", started);
    yield* TestClock.adjust("1 minute");
    assert.deepEqual(started, ["silent"]);
    yield* TestClock.adjust("5 minutes");
    assert.deepEqual(started, ["silent", "next"]);
  }).pipe(Effect.provide(layer)),
);

it.effect("a prompt sent again after a restart is counted once its wait is over", () =>
  Effect.gen(function* () {
    const launches = yield* DelegateLaunches.DelegateLaunches;
    const marks: Array<boolean> = [];
    yield* refuse({ resetInDays: 3 });
    yield* acquireInTime(launches, ACCOUNT, PARENT, RunAttemptId.make("resend"), {
      ...slot,
      setResendWaiting: (waiting) => Effect.sync(() => void marks.push(waiting)),
    }).pipe(Effect.scoped, Effect.forkScoped);
    yield* TestClock.adjust("2 minutes");
    assert.deepEqual(marks, [true, false]);
  }).pipe(Effect.provide(layer)),
);
