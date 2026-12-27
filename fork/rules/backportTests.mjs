// Upstream's tests for its fixes in `backports.mjs`. They leave together with their fix.
import { anchored } from "./identity-edits.mjs";

const RECOVERY_TEST = "apps/server/src/orchestration-v2/ProjectionRecovery.test.ts";

export const edits = [
  anchored(
    "unreadable-test-1",
    RECOVERY_TEST,
    `  ProviderTurnId,
  RunId,
`,
    `  ProviderTurnId,
  RunAttemptId,
  RunId,
`,
  ),
  anchored(
    "unreadable-test-2",
    RECOVERY_TEST,
    `import * as ServerSettings from "../serverSettings.ts";
import * as EffectOutbox from "./EffectOutbox.ts";
`,
    `import * as ServerSettings from "../serverSettings.ts";
import * as DelegateLaunches from "./DelegateLaunches.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as EffectOutbox from "./EffectOutbox.ts";
`,
  ),
  anchored(
    "unreadable-test-3",
    RECOVERY_TEST,
    `
it.effect.each(["startup", "shutdown"] as const)(
  "stops a detached session and its orphaned active provider thread on %s",
`,
    `
it.effect.each(["startup", "shutdown"] as const)(
  "%s recovers the other threads when some hold a row this build cannot decode",
  (trigger) =>
    Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const recovery = yield* ProviderRuntimeRecovery.ProviderRuntimeRecoveryService;
      const sql = yield* SqlClient.SqlClient;
      const now = yield* DateTime.now;
      const unreadable = yield* createThread("a-unreadable");
      const unreadableMessage = yield* createThread("b-unreadable-message");
      const readable = yield* createThread("c-readable");
      const unreadableRunId = yield* createRun(unreadable, "running");
      const queuedRunId = yield* createRun(unreadableMessage, "queued", {
        startedAt: null,
        queuePosition: 1,
      });
      const messageId = MessageId.make(\`message:\${queuedRunId}\`);
      yield* projections.apply({
        id: EventId.make(\`event:\${messageId}\`),
        type: "message.updated",
        threadId: unreadableMessage,
        runId: queuedRunId,
        occurredAt: now,
        payload: {
          id: messageId,
          threadId: unreadableMessage,
          runId: queuedRunId,
          nodeId: null,
          role: "user",
          text: "Queued work",
          attachments: [],
          streaming: false,
          createdAt: now,
          updatedAt: now,
          createdBy: "user",
          creationSource: "web",
        },
      });
      yield* createRun(readable, "running");
      yield* sql\`
        UPDATE orchestration_v2_projection_runs
        SET payload_json = json_set(payload_json, '$.status', 'from-a-newer-build')
        WHERE run_id = \${unreadableRunId}
      \`;
      // Read only after the thread's recovery projection decoded.
      yield* sql\`
        UPDATE orchestration_v2_projection_messages
        SET payload_json = json_set(payload_json, '$.role', 'from-a-newer-build')
        WHERE message_id = \${messageId}
      \`;
      assert.deepEqual(yield* projections.getRecoveryThreadIds("runtime"), [
        unreadable,
        unreadableMessage,
        readable,
      ]);

      const summary = yield* recovery.reconcile(trigger);

      assert.equal(summary.terminalizedRuns, 1);
      assert.deepEqual(yield* projections.getRecoveryThreadIds("runtime"), [
        unreadable,
        unreadableMessage,
      ]);
    }).pipe(Effect.provide(layerRecoveryTest)),
);

it.effect("startup keeps other usage limits when one limited thread cannot be decoded", () =>
  Effect.gen(function* () {
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const launches = yield* DelegateLaunches.DelegateLaunches;
    const sql = yield* SqlClient.SqlClient;
    const now = yield* DateTime.now;
    const createLimitedThread = Effect.fnUntraced(function* (name: string, model: string) {
      const threadId = yield* createThread(name);
      const runId = yield* createRun(threadId, "failed", {
        completedAt: now,
        modelSelection: { ...modelSelection, model },
      });
      yield* projections.apply({
        id: EventId.make(\`event:\${runId}:limit\`),
        type: "turn-item.updated",
        threadId,
        runId,
        occurredAt: now,
        payload: {
          id: TurnItemId.make(\`\${runId}:limit\`),
          threadId,
          runId,
          nodeId: null,
          providerThreadId: null,
          providerTurnId: null,
          nativeItemRef: null,
          parentItemId: null,
          ordinal: 1,
          status: "failed",
          title: "Usage limit reached",
          startedAt: now,
          completedAt: now,
          updatedAt: now,
          type: "error",
          failure: {
            class: "usage_limit",
            message: "Plan limit reached.",
            resetAt: "2099-01-01T00:00:00.000Z",
            code: "usageLimitExceeded",
            retryable: null,
          },
        },
      });
      return threadId;
    });
    const unreadable = yield* createLimitedThread("a-unreadable-limit", "unreadable-model");
    yield* createLimitedThread("b-readable-limit", "readable-model");
    yield* sql\`
      UPDATE orchestration_v2_projection_threads
      SET payload_json = json_set(payload_json, '$.settledOverride', 'from-a-newer-build')
      WHERE thread_id = \${unreadable}
    \`;
    const restored = [] as Array<string | undefined>;
    const recovery = yield* ProviderRuntimeRecovery.make.pipe(
      Effect.provideService(DelegateLaunches.DelegateLaunches, {
        ...launches,
        observe: (_instanceId, item) =>
          Effect.sync(() => {
            restored.push("model" in item ? item.model : undefined);
          }),
      }),
      Effect.provide(ServerSettings.layerTest()),
    );

    yield* recovery.reconcile("startup");

    assert.deepEqual(restored, ["readable-model"]);
  }).pipe(
    Effect.provide(
      Layer.merge(
        layerRecoveryTest,
        DelegateLaunches.layer.pipe(Layer.provide(ProviderInstanceRegistry.layerEmpty)),
      ),
    ),
  ),
);

it.effect("a database failure in a later read still stops startup recovery", () =>
  Effect.gen(function* () {
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const sql = yield* SqlClient.SqlClient;
    const threadId = yield* createThread("database-failure");
    yield* createRun(threadId, "running", {
      activeAttemptId: RunAttemptId.make("attempt:database-failure"),
    });
    const recovery = yield* ProviderRuntimeRecovery.make.pipe(
      Effect.provideService(ProjectionStore.ProjectionStoreV2, {
        ...projections,
        getThreadRecords: (...args) =>
          sql\`DROP TABLE orchestration_v2_projection_provider_turns\`.pipe(
            Effect.orDie,
            Effect.andThen(projections.getThreadRecords(...args)),
          ),
      }),
      Effect.provide(ServerSettings.layerTest()),
    );

    const error = yield* recovery.reconcile("startup").pipe(Effect.flip);

    assert.equal(error.operation, "read-projections");
    assert.equal(error.threadId, threadId);
  }).pipe(Effect.provide(layerRecoveryTest)),
);

it.effect.each(["startup", "shutdown"] as const)(
  "stops a detached session and its orphaned active provider thread on %s",
`,
  ),
];
