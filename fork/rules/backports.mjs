// Fixes that upstream made after the release we build on. An edit that stops the run has arrived with a release: take it out.
import { anchored } from "./identity-edits.mjs";

const WORKER = "apps/server/src/orchestration-v2/EffectWorker.ts";
const WORKER_TEST = "apps/server/src/orchestration-v2/EffectWorker.test.ts";
const STORE = "apps/server/src/orchestration-v2/ProjectionStore.ts";
const RECOVERY = "apps/server/src/orchestration-v2/ProviderRuntimeRecoveryService.ts";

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

// Upstream 3be75cfbc6f: one thread with an unreadable row no longer keeps the server from starting.
const unreadable = [
  anchored(
    "unreadable-limit-1",
    STORE,
    `        const rows = yield* sql<{
          readonly payload_json: string;
`,
    `        const rows = yield* sql<{
          readonly thread_id: string;
          readonly payload_json: string;
`,
  ),
  anchored(
    "unreadable-limit-2",
    STORE,
    `        }>\`
          SELECT t.payload_json, t.updated_at, r.run_id, r.completed_at, r.requested_at,
            json_extract(r.payload_json, '$.modelSelection.model') AS run_model,
`,
    `        }>\`
          SELECT t.thread_id, t.payload_json, t.updated_at, r.run_id, r.completed_at, r.requested_at,
            json_extract(r.payload_json, '$.modelSelection.model') AS run_model,
`,
  ),
  anchored(
    "unreadable-limit-3",
    STORE,
    `        for (const row of rows) {
          const thread = yield* decodeThreadRow(row);
          const item = yield* decodeTurnItemPayload(row.failure_payload_json);
          const summary = threadErrorSummary(
`,
    `        for (const row of rows) {
          // One undecodable thread must not hide the others' limits, or stop the server from starting.
          const decoded = yield* Effect.all([
            decodeThreadRow(row),
            decodeTurnItemPayload(row.failure_payload_json),
          ]).pipe(
            Effect.tapError((cause) =>
              Effect.logWarning("Skipped an unreadable thread during usage-limit recovery", {
                threadId: row.thread_id,
                cause,
              }),
            ),
            Effect.option,
          );
          if (Option.isNone(decoded)) continue;
          const [thread, item] = decoded.value;
          const summary = threadErrorSummary(
`,
  ),
  anchored(
    "unreadable-thread-1",
    RECOVERY,
    `import * as SqlClient from "effect/sql/SqlClient";

`,
    `import * as SqlClient from "effect/sql/SqlClient";
import * as SqlError from "effect/sql/SqlError";

`,
  ),
  anchored(
    "unreadable-thread-2",
    RECOVERY,
    `const isProviderRuntimeRecoveryError = Schema.is(ProviderRuntimeRecoveryError);

`,
    `const isProviderRuntimeRecoveryError = Schema.is(ProviderRuntimeRecoveryError);
const isProjectionStoreError = Schema.is(ProjectionStore.ProjectionStoreV2Error);

function isUnreadableThread(error: ProviderRuntimeRecoveryError): boolean {
  if (error.operation !== "read-projections" || !isProjectionStoreError(error.cause)) return false;
  // Some reads wrap their failure in more than one projection error.
  let cause: unknown = error.cause;
  while (isProjectionStoreError(cause)) cause = cause.cause;
  return !SqlError.isSqlError(cause);
}

`,
  ),
  anchored(
    "unreadable-thread-3",
    RECOVERY,
    `        for (const threadId of threadIds.slice(offset, offset + groupSize)) {
          const projection = yield* projections.getRuntimeRecoveryProjection(threadId).pipe(
            Effect.mapError(
              (cause) =>
                new ProviderRuntimeRecoveryError({
                  operation: "read-projections",
                  threadId,
                  cause,
                }),
            ),
          );
          const enabled =
            continueAfterRestart !== null &&
            resolveProjectSettings(continueAfterRestart, projection.thread.projectId).settings
              .continueThreadsAfterServerUpdate;
          const result = yield* reconcileProjection(projection, trigger, enabled, stoppedThisPass);
          for (const session of projection.providerSessions) {
`,
    `        for (const threadId of threadIds.slice(offset, offset + groupSize)) {
          const reconciled = yield* Effect.gen(function* () {
            const projection = yield* projections.getRuntimeRecoveryProjection(threadId).pipe(
              Effect.mapError(
                (cause) =>
                  new ProviderRuntimeRecoveryError({
                    operation: "read-projections",
                    threadId,
                    cause,
                  }),
              ),
            );
            const enabled =
              continueAfterRestart !== null &&
              resolveProjectSettings(continueAfterRestart, projection.thread.projectId).settings
                .continueThreadsAfterServerUpdate;
            const result = yield* reconcileProjection(
              projection,
              trigger,
              enabled,
              stoppedThisPass,
            );
            return { projection, result };
          }).pipe(
            // One undecodable row must not stop the other threads, or the server, from starting.
            // A failing database still does. A thread's events are written after its last read.
            Effect.catchIf(isUnreadableThread, (cause) =>
              Effect.logWarning("Skipped an unreadable thread during runtime recovery", {
                threadId,
                cause,
              }).pipe(Effect.as(undefined)),
            ),
          );
          if (reconciled === undefined) continue;
          const { projection, result } = reconciled;
          for (const session of projection.providerSessions) {
`,
  ),
];

export const edits = [...fullDisk, ...unreadable];
