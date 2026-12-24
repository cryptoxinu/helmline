import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import type { Upgrade } from "./contract.ts";
import { copyBeforeUpgrade, makeDaily } from "./keeper.ts";
import { BackupError, type BackupPort } from "./port.ts";

const makeDisk = (options: { upgrade?: Upgrade; isFull?: boolean } = {}) => {
  const names: string[] = [];
  const port: BackupPort = {
    upgrade: Effect.succeed(options.upgrade ?? null),
    announce: Effect.void,
    names: Effect.sync(() => [...names]),
    copy: (name) =>
      options.isFull
        ? Effect.fail(new BackupError({ cause: "full" }))
        : Effect.sync(() => void names.push(name)),
    remove: (name) => Effect.sync(() => void names.splice(names.indexOf(name), 1)),
  };
  return { names, port, options };
};

it.effect("copies once a day and keeps the last three", () =>
  Effect.gen(function* () {
    const { names, port } = makeDisk();
    const look = makeDaily(port);
    yield* look();
    yield* look();
    assert.deepEqual(names, ["1970-01-01T00-00-00Z-daily"]);
    for (let day = 1; day <= 4; day++) {
      yield* TestClock.adjust("1 day");
      yield* look();
    }
    assert.deepEqual(names, [
      "1970-01-03T00-00-00Z-daily",
      "1970-01-04T00-00-00Z-daily",
      "1970-01-05T00-00-00Z-daily",
    ]);
  }),
);

it.effect("a copy that failed is tried again after an hour, and the old ones stay", () =>
  Effect.gen(function* () {
    const { names, port, options } = makeDisk();
    const look = makeDaily(port);
    yield* look();
    options.isFull = true;
    yield* TestClock.adjust("1 day");
    yield* Effect.ignore(look());
    options.isFull = false;
    yield* look();
    assert.strictEqual(names.length, 1);
    yield* TestClock.adjust("1 hour");
    yield* look();
    assert.strictEqual(names.length, 2);
  }),
);

it.effect("copies before an upgrade, and only then", () =>
  Effect.gen(function* () {
    const same = makeDisk();
    yield* copyBeforeUpgrade(same.port);
    assert.deepEqual(same.names, []);
    const { names, port } = makeDisk({ upgrade: { from: 164, to: 170 } });
    yield* copyBeforeUpgrade(port);
    assert.deepEqual(names, ["1970-01-01T00-00-00Z-upgrade-164-170"]);
  }),
);

it.effect("a full disk does not keep the app from starting", () =>
  Effect.gen(function* () {
    const { names, port } = makeDisk({ upgrade: { from: 164, to: 170 }, isFull: true });
    yield* copyBeforeUpgrade(port);
    assert.deepEqual(names, []);
  }),
);
