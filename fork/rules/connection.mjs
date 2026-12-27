// A turn that the network cut off goes on by itself; see `apps/server/src/fork/connection`.
import { anchored } from "./identity-edits.mjs";

const root = "apps/server/src/orchestration-v2/";
const CONTINUE = root + "RestartContinuation.ts";
const ORCHESTRATOR = root + "Orchestrator.ts";
const OUTBOX = root + "EffectOutbox.ts";
const after = (id, file, line, added) => anchored(id, file, line, line + added);

export const edits = [
  after(
    "connection-wait-import",
    ORCHESTRATOR,
    'import * as ServerSettings from "../serverSettings.ts";\n',
    'import * as Tries from "../fork/connection/adapters/runs.ts";\n',
  ),
  // When the wait is over, being failed is enough: "connection-accept" has the last word when the
  // turn is sent, and takes only one that lost its connection.
  anchored(
    "connection-source",
    CONTINUE,
    `      !continuationFailedBeforePrompt(source, projection.providerTurns)
    )
      return yield* skip("source-ineligible");
    const reason = restartContinuationBlockReason(
      projection,
      source,
      yield* DateTime.now,
      isRestartNoteSource(source, projection.providerTurns),
`,
    `      !continuationFailedBeforePrompt(source, projection.providerTurns) &&
      source.status !== "failed"
    )
      return yield* skip("source-ineligible");
    const reason = restartContinuationBlockReason(
      projection,
      source,
      yield* DateTime.now,
      isRestartNoteSource(source, projection.providerTurns) || source.status === "failed",
`,
  ),
  anchored(
    "connection-summary",
    CONTINUE,
    "              : note.settled\n",
    `              : source.status === "failed"
                ? "The turn was cut off, so Helmline continued it"
              : note.settled\n`,
  ),
  anchored(
    "connection-accept",
    ORCHESTRATOR,
    "          continuationFailedBeforePrompt(source, projection.providerTurns)\n",
    `          continuationFailedBeforePrompt(source, projection.providerTurns) ||
          Tries.lostConnection(source, projection.turnItems)\n`,
  ),
  anchored(
    "connection-accept-ended",
    ORCHESTRATOR,
    "          isRestartNoteSource(source, projection.providerTurns),\n",
    `          isRestartNoteSource(source, projection.providerTurns) ||
            Tries.lostConnection(source, projection.turnItems),\n`,
  ),
  // How long to wait, in place of upstream's answer that only a restart's own turn goes on.
  anchored(
    "connection-wait",
    ORCHESTRATOR,
    `    const delayMs = continuationStartRetryDelayMs(run, projection);
    if (delayMs !== undefined) return { run, delayMs };\n`,
    `    const settings = yield* serverSettings.getSettings.pipe(Effect.orDie);
    const delayMs = Tries.waitToContinue(run, projection, settings, continuationStartRetryDelayMs);
    if (delayMs !== undefined) return { run, delayMs, thread: projection.thread };\n`,
  ),
  // The thread says when, together with the try itself.
  anchored(
    "connection-tells",
    ORCHESTRATOR,
    "    yield* writeSystemEvents(\n      [],\n      [\n        {\n          id: `effect:restart-continuation:",
    "    yield* writeSystemEvents(\n      [Tries.goesOn(retry.thread, run.id, yield* DateTime.now, delayMs)],\n      [\n        {\n          id: `effect:restart-continuation:",
  ),
  // Who waits for the turn can ask before the try is written; then it is written for them.
  anchored(
    "connection-pending",
    ORCHESTRATOR,
    "        return awaitsRestartContinuation(run).pipe(Effect.orElseSucceed(() => false));\n",
    `        return Tries.hasTry({
          isPending: restartBlocksAutoSettlement(run),
          written: getRestartContinuation(run),
          write: threadDispatch.withLock(
            run.threadId,
            retryContinuationStart(run.threadId, run.id),
          ),
        }).pipe(Effect.orElseSucceed(() => false));\n`,
  ),
  // The queue waits for the try, without a hold; so a hold stays what it is, the person's own.
  anchored(
    "connection-queue-waits",
    ORCHESTRATOR,
    "      const queuedMessage = projection.messages.find(\n        (candidate) => candidate.id === storedQueuedRun.userMessageId,\n",
    `      const lastRun = latestExecutedRun(projection.runs);
      if (
        options?.userStarted !== true &&
        lastRun?.status === "failed" &&
        Option.exists(yield* getRestartContinuation(lastRun), ({ status }) => status === "pending")
      )
        return;
      const queuedMessage = projection.messages.find(
        (candidate) => candidate.id === storedQueuedRun.userMessageId,\n`,
  ),
  // A try that came to nothing leaves the queue as the failure would have.
  anchored(
    "connection-queue-given-up",
    ORCHESTRATOR,
    "          yield* endRestartLoad(threadId, sourceRunId);\n        }\n",
    `          yield* endRestartLoad(threadId, sourceRunId);
          yield* threadDispatch.withLock(
            threadId,
            startNextQueuedRun(threadId, { latestRunEnded: true }),
          );
        }\n`,
  ),
  // Every place that asks whether a failed turn still goes on; upstream asks it of its own only.
  anchored(
    "connection-schedule",
    ORCHESTRATOR,
    "        if (run.restartContinuationOfRunId !== undefined) {\n          // Before the parent",
    '        if (run.restartContinuationOfRunId !== undefined || run.status === "failed") {\n          // Before the parent',
  ),
  anchored(
    "connection-stop-all",
    ORCHESTRATOR,
    '          (run.status === "failed" && run.restartContinuationOfRunId !== undefined)) &&\n',
    '          run.status === "failed") &&\n',
  ),
  anchored(
    "connection-settle",
    ORCHESTRATOR,
    '      run.status === "failed" &&\n      run.restartContinuationOfRunId !== undefined &&\n',
    '      run.status === "failed" &&\n',
  ),
  // A Stop ends the try at once, so a parent need not wait for it to be due.
  after(
    "connection-stop-try",
    ORCHESTRATOR,
    "          stoppedRun = true;\n          yield* signalRunInterrupt(event.payload.runId);\n",
    "          yield* Tries.stopTry(effectOutbox, event.threadId, event.payload.runId);\n",
  ),
  // A try that is not due yet holds nothing up; upstream's own could hold a new message for minutes.
  anchored(
    "connection-not-due",
    OUTBOX,
    "                    ? sql`active.effect_type != 'provider-runtime.continue'`\n                    : sql`1 = 1`\n",
    `                    ? sql\`active.effect_type != 'provider-runtime.continue'\`
                    : availableBefore === undefined
                      ? sql\`active.effect_type != 'provider-runtime.continue'\`
                      : sql\`NOT (active.effect_type = 'provider-runtime.continue' AND active.available_at > \${availableBefore})\`\n`,
  ),
  // A newer turn takes the place of a try, so what waits for the try need not wait until it is due.
  anchored(
    "connection-replaced",
    OUTBOX,
    "          // A purge runs only after the thread's earlier jobs,",
    `          yield* Effect.forEach(
            effects.filter((effect) => effect.request.type === "provider-turn.start"),
            (start) => sql\`
              UPDATE orchestration_v2_effect_outbox
              SET available_at = \${nowIso}, updated_at = \${nowIso}
              WHERE thread_id = \${start.threadId} AND status = 'pending'
                AND effect_type = 'provider-runtime.continue' AND available_at > \${nowIso}
            \`,
            { concurrency: 1, discard: true },
          );
          // A purge runs only after the thread's earlier jobs,`,
  ),
  // The rows of every thread list: a turn that goes on by itself has not failed. The bar above the
  // message box says when.
  anchored(
    "connection-row",
    "packages/client-runtime/src/state/threadStatus.ts",
    `export function resolveThreadListStatus(thread: ThreadListStatusInput): ThreadListStatus {
  const request = resolveThreadRequest(thread);
  if (request) return request;
  const connectionStatus = resolveThreadConnectionStatus(thread);
  if (connectionStatus !== null) return connectionStatus;
`,
    `export function resolveThreadListStatus(
  thread: ThreadListStatusInput &
    Partial<Pick<EnvironmentThreadShell, "limitRecovery" | "latestRun">>,
): ThreadListStatus {
  const request = resolveThreadRequest(thread);
  if (request) return request;
  const connectionStatus = resolveThreadConnectionStatus(thread);
  if (connectionStatus !== null) return connectionStatus;
  if (
    thread.runtime?.status === "failed" &&
    thread.runtime.lastErrorClass !== "usage_limit" &&
    thread.limitRecovery?.autoResume === true &&
    thread.limitRecovery.runId === thread.latestRun?.runId &&
    // oxlint-disable-next-line effecttsgo/global-date -- a row is drawn outside any Effect.
    Date.parse(thread.limitRecovery.resetAt) > Date.now()
  ) {
    return "waiting";
  }
`,
  ),
];
