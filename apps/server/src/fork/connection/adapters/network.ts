// The network as this Mac sees it, and the waiting tries in upstream's outbox.
import * as NodeDnsPromises from "node:dns/promises";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import { ConnectionError, type ConnectionPort } from "../port.ts";

/** Where the agents go anyway. One name that is found is enough; nothing is sent to them. */
const PROVIDERS = ["api.anthropic.com", "chatgpt.com", "oauth2.googleapis.com"];

/** Behind a proxy this Mac may find no name at all and still be connected. */
const hasProxy = ["HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy"].some(
  (name) => (process.env[name] ?? "") !== "",
);

/** @param lookup finds one name, or fails */
export const anyFound = (lookup: (host: string) => Promise<object>) =>
  Effect.raceAll(
    PROVIDERS.map((host) =>
      Effect.tryPromise({
        try: () => lookup(host),
        catch: (cause) => new ConnectionError({ cause }),
      }),
    ),
  ).pipe(
    Effect.timeout("5 seconds"),
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  );

const isOnline = hasProxy ? Effect.succeed(true) : anyFound((host) => NodeDnsPromises.lookup(host));

const inOurWords = Effect.mapError((cause: unknown) => new ConnectionError({ cause }));

export const makePort = Effect.fn("connection.makePort")(function* (
  online: Effect.Effect<boolean>,
) {
  const sql = yield* SqlClient.SqlClient;
  const from = (now: DateTime.Utc, ms: number) =>
    DateTime.formatIso(DateTime.add(now, { milliseconds: ms }));

  /** Only turns that failed: what a restart itself cut off is upstream's to time. */
  const due = (now: DateTime.Utc, soonMs: number, outageMs: number) => sql`
      effect_type = 'provider-runtime.continue' AND status = 'pending'
      AND available_at < ${from(now, soonMs)}
      AND EXISTS (
        SELECT 1 FROM orchestration_v2_projection_runs run
        WHERE run.run_id = json_extract(orchestration_v2_effect_outbox.payload_json, '$.sourceRunId')
          AND run.status = 'failed' AND run.completed_at > ${from(now, -outageMs)}
      )`;

  return {
    isOnline: online,
    isTryDue: Effect.fnUntraced(function* (soonMs: number, outageMs: number) {
      const now = yield* DateTime.now;
      const rows = yield* sql`
          SELECT 1 FROM orchestration_v2_effect_outbox WHERE ${due(now, soonMs, outageMs)} LIMIT 1`;
      return rows.length > 0;
    }, inOurWords),
    putOff: Effect.fnUntraced(function* (soonMs: number, outageMs: number) {
      const now = yield* DateTime.now;
      yield* sql`
          UPDATE orchestration_v2_effect_outbox SET available_at = ${from(now, soonMs)}
          WHERE ${due(now, soonMs, outageMs)}`;
    }, inOurWords),
  } satisfies ConnectionPort;
});

/** @param start makes the look that the scheduler repeats every few seconds */
export const layer = <E>(start: (port: ConnectionPort) => () => Effect.Effect<void, E>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const scheduler = yield* Scheduler.Scheduler;
      const look = start(yield* makePort(isOnline));
      yield* scheduler.register("connection", look());
    }),
  );
