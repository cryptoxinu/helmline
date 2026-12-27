// Fixes that upstream made after the release we build on. An edit that stops the run has arrived with a release: take it out.
import { anchored } from "./identity-edits.mjs";

const WORKER = "apps/server/src/orchestration-v2/EffectWorker.ts";
const WORKER_TEST = "apps/server/src/orchestration-v2/EffectWorker.test.ts";

// Upstream 7140aefc5fb: a full disk no longer blocks a thread until the server restarts.
const fullDisk = [
  anchored(
    "full-disk-import",
    WORKER,
    'import * as Option from "effect/Option";\n',
    'import * as Option from "effect/Option";\nimport * as Predicate from "effect/Predicate";\n',
  ),
  anchored(
    "full-disk-code",
    WORKER,
    "// Only the claiming worker settles its row, and a running row blocks every later effect on its\n",
    "const SQLITE_FULL = 13;\n\n// Only the claiming worker settles its row, and a running row blocks every later effect on its\n",
  ),
  anchored(
    "full-disk-retry",
    WORKER,
    `const isLockTimeout = (error: EffectOutbox.EffectOutboxError) =>
  SqlError.isSqlError(error.cause) && error.cause.reason._tag === "LockTimeoutError";
const lockRetrySchedule = Schedule.spaced(Duration.millis(100));
const retryWhileLocked = <A>(settlement: Effect.Effect<A, EffectOutbox.EffectOutboxError>) =>
  Effect.interruptible(
    // oxlint-disable-next-line t3code/no-unbounded-retry -- an unsettled row blocks its thread until restart, so this waits out the lock
    Effect.retry(settlement, { schedule: lockRetrySchedule, while: isLockTimeout }),
  );
`,
    `const isLocked = ({ cause }: EffectOutbox.EffectOutboxError) =>
  SqlError.isSqlError(cause) && cause.reason._tag === "LockTimeoutError";
const isLockedOrFull = (error: EffectOutbox.EffectOutboxError) =>
  isLocked(error) ||
  (SqlError.isSqlError(error.cause) &&
    Predicate.hasProperty(error.cause.reason.cause, "errcode") &&
    error.cause.reason.cause.errcode === SQLITE_FULL);
const settlementRetrySchedule = Schedule.spaced(Duration.millis(100));
const retryWhile =
  (waitsOut: (error: EffectOutbox.EffectOutboxError) => boolean) =>
  <A>(settlement: Effect.Effect<A, EffectOutbox.EffectOutboxError>) =>
    Effect.interruptible(
      // oxlint-disable-next-line t3code/no-unbounded-retry -- an unsettled row blocks its thread until restart, so this waits out the lock or the full disk
      Effect.retry(settlement, { schedule: settlementRetrySchedule, while: waitsOut }),
    );
const retryWhileLocked = retryWhile(isLocked);
const retryWhileLockedOrFull = retryWhile(isLockedOrFull);
`,
  ),
  anchored(
    "full-disk-requeue",
    WORKER,
    "                retryWhileLocked,\n                Effect.flatMap((requeued) =>",
    "                retryWhileLockedOrFull,\n                Effect.flatMap((requeued) =>",
  ),
  anchored(
    "full-disk-terminalize",
    WORKER,
    "            retryWhileLocked,\n            Effect.flatMap((failed) =>",
    "            retryWhileLockedOrFull,\n            Effect.flatMap((failed) =>",
  ),
  anchored(
    "full-disk-test",
    WORKER_TEST,
    'it.effect("keeps requeueing a failed claim while the database is locked", () =>\n',
    `it.effect.each([
  ["locked", new SqlError.LockTimeoutError({ cause: null })],
  ["full", SqlError.classifySqliteError({ errcode: 13, errno: 13 })],
] as const)("keeps requeueing a failed claim while the database is %s", ([state, reason]) =>
`,
  ),
  anchored(
    "full-disk-test-cause",
    WORKER_TEST,
    `                cause: new SqlError.SqlError({
                  reason: new SqlError.LockTimeoutError({ cause: null }),
                }),
`,
    "                cause: new SqlError.SqlError({ reason }),\n",
  ),
  anchored(
    "full-disk-test-text",
    WORKER_TEST,
    'cause: "simulated database is locked",',
    "cause: `simulated database is ${state}`,",
  ),
];

export const edits = [...fullDisk];
