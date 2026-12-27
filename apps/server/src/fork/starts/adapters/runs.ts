// Turns that are starting, on upstream's projections, outbox and start service.
import { NodeId, RunAttemptId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as EffectOutbox from "../../../orchestration-v2/EffectOutbox.ts";
import * as ProjectionStore from "../../../orchestration-v2/ProjectionStore.ts";
import * as TurnStart from "../../../orchestration-v2/ProviderTurnStartService.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import type { Start } from "../contract.ts";
import { StartsError, type StartsPort } from "../port.ts";

type Row = Omit<Start, "hasWork"> & { readonly hasWork: number };

const inOurWords = Effect.mapError((cause: unknown) => new StartsError({ cause }));

export const makePort = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const outbox = yield* EffectOutbox.EffectOutboxV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const turnStart = yield* TurnStart.ProviderTurnStartServiceV2;

  /** The steps that lead to a run's start; `detach` frees the conversation from its last account. */
  const leadsTo = (runId: string | ReturnType<typeof sql.literal>) => sql`(
    (effect_type IN ('provider-turn.start', 'provider-turn.restart')
      AND json_extract(payload_json, '$.runId') = ${runId})
    OR (effect_type = 'provider-session.detach'
      AND json_extract(payload_json, '$.handoffRunId') = ${runId}))`;

  const starting = sql<Row>`
    SELECT run.thread_id AS "threadId", run.run_id AS "runId",
      json_extract(run.payload_json, '$.activeAttemptId') AS "attemptId",
      json_extract(run.payload_json, '$.rootNodeId') AS "rootNodeId",
      EXISTS (
        SELECT 1 FROM orchestration_v2_effect_outbox
        WHERE thread_id = run.thread_id AND status IN ('pending', 'running')
          AND ${leadsTo(sql.literal("run.run_id"))}
      ) AS "hasWork",
      (
        SELECT effect_type FROM orchestration_v2_effect_outbox
        WHERE thread_id = run.thread_id AND status = 'running'
          AND effect_type != 'thread-title.generate'
          AND NOT ${leadsTo(sql.literal("run.run_id"))}
        LIMIT 1
      ) AS "behind"
    FROM orchestration_v2_projection_runs run
    JOIN orchestration_v2_projection_threads thread ON thread.thread_id = run.thread_id
    WHERE run.status = 'starting' AND thread.deleted_at IS NULL
      AND json_extract(run.payload_json, '$.activeAttemptId') IS NOT NULL
      AND json_extract(run.payload_json, '$.rootNodeId') IS NOT NULL
  `.pipe(
    Effect.map((rows) => rows.map((row) => ({ ...row, hasWork: row.hasWork === 1 }))),
    inOurWords,
  );

  return {
    starting,
    end: Effect.fnUntraced(function* (start: Start, reason: string) {
      const threadId = ThreadId.make(start.threadId);
      const runId = RunId.make(start.runId);
      yield* turnStart.failStartingRun({
        threadId,
        runId,
        attemptId: RunAttemptId.make(start.attemptId),
        rootNodeId: NodeId.make(start.rootNodeId),
        message: reason,
      });
      // It may have started in this moment; its work must then go on.
      if ((yield* projections.getRun(threadId, runId))?.status !== "failed") return;
      const now = DateTime.formatIso(yield* DateTime.now);
      const stopped = yield* sql<{ readonly effectId: string }>`
        UPDATE orchestration_v2_effect_outbox
        SET status = 'cancelled', lease_owner = NULL, completed_at = ${now}, updated_at = ${now},
          last_error = ${reason}
        WHERE thread_id = ${threadId} AND status IN ('pending', 'running') AND ${leadsTo(runId)}
        RETURNING effect_id AS "effectId"
      `;
      yield* outbox.signalCancellations(stopped.map(({ effectId }) => effectId));
    }, inOurWords),
  } satisfies StartsPort;
});

/** @param start makes the look that the scheduler repeats every few seconds */
export const layer = <E>(start: (port: StartsPort) => () => Effect.Effect<void, E>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const scheduler = yield* Scheduler.Scheduler;
      const look = start(yield* makePort);
      yield* scheduler.register("starts", look());
    }),
  );
