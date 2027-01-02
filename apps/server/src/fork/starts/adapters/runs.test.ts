import { assert, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  ProjectId,
  type RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProviderAdapter } from "@t3tools/provider-core/server/ProviderAdapter";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as EffectWorker from "../../../orchestration-v2/EffectWorker.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import { makeSweep } from "../sweep.ts";
import * as Starts from "./runs.ts";

const DRIVER = ProviderDriverKind.make("claudeAgent");
const ACCOUNT = ProviderInstanceId.make("claudeAgent");
const MODEL = "claude-test";
const THREAD = ThreadId.make("thread:starts");

/** The real orchestrator with an agent whose program never opens for the threads named here. */
const makeApp = Effect.gen(function* () {
  const cwd = yield* checkpointWorkspace("starts");
  const silent = new Set<string>();
  const work = new Map<string, Effect.Effect<void>>();
  const scripted = McpToolkitSupport.makeScriptedProviderAdapter({
    instanceId: ACCOUNT,
    driver: DRIVER,
    model: MODEL,
    cwd,
    capabilities: ClaudeProviderCapabilities,
    turns: [],
  });
  const adapter: ProviderAdapter["Service"] = {
    ...scripted,
    openSession: (input) =>
      silent.has(input.threadId) || silent.has("every")
        ? Effect.never
        : scripted.openSession(input),
  };
  const layerScheduler = Layer.succeed(Scheduler.Scheduler, {
    register: <E, R>(name: string, task: Effect.Effect<void, E, R>) =>
      Effect.map(Effect.context<R>(), (context) => {
        work.set(name, task.pipe(Effect.provideContext(context), Effect.orDie));
      }),
  });
  const layer = Starts.layer(makeSweep).pipe(
    Layer.provide(layerScheduler),
    Layer.provideMerge(
      McpToolkitSupport.makeMcpTestBaseLayer({
        prefix: "starts-",
        name: "starts",
        adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([adapter]),
      }),
    ),
  );
  return { cwd, silent, look: Effect.suspend(() => work.get("starts")!), layer };
});

const create = (cwd: string) =>
  Orchestrator.OrchestratorV2.use((orchestrator) =>
    orchestrator.dispatch({
      type: "thread.create",
      commandId: CommandId.make("create"),
      threadId: THREAD,
      projectId: ProjectId.make("project:starts"),
      title: "Thread",
      modelSelection: { instanceId: ACCOUNT, model: MODEL },
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: cwd,
      createdBy: "user",
      creationSource: "web",
    }),
  );

const send = (text: string, type: "start_immediately" | "queue_after_active") =>
  Orchestrator.OrchestratorV2.use((orchestrator) =>
    orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make(`send:${text}`),
      threadId: THREAD,
      messageId: MessageId.make(`message:${text}`),
      text,
      attachments: [],
      dispatchMode: { type },
      modelSelection: { instanceId: ACCOUNT, model: MODEL },
      createdBy: "user",
      creationSource: "web",
    }),
  );

const projection = (threadId = THREAD) =>
  Orchestrator.OrchestratorV2.use((orchestrator) => orchestrator.getThreadProjection(threadId));

/** Waits, without the clock, until the thread looks as described. */
const until = (
  isThere: (thread: Effect.Success<ReturnType<typeof projection>>) => boolean,
  threadId = THREAD,
) =>
  Orchestrator.OrchestratorV2.use((orchestrator) =>
    orchestrator.streamDomainEventsFrom(0).pipe(
      Stream.mapEffect(() => projection(threadId)),
      Stream.takeUntil(isThere),
      Stream.runDrain,
    ),
  );

const runOnce = EffectWorker.OrchestrationEffectWorkerV2.use((worker) => worker.runOnce());

const outbox = (runId: RunId) =>
  SqlClient.SqlClient.use(
    (sql) => sql<{ readonly status: string }>`
      SELECT status FROM orchestration_v2_effect_outbox
      WHERE effect_type = 'provider-turn.start' AND json_extract(payload_json, '$.runId') = ${runId}`,
  ).pipe(Effect.map((rows) => rows.map(({ status }) => status)));

const setOutbox = (runId: RunId, status: string) =>
  SqlClient.SqlClient.use(
    (sql) => sql`
      UPDATE orchestration_v2_effect_outbox SET status = ${status}
      WHERE effect_type = 'provider-turn.start' AND json_extract(payload_json, '$.runId') = ${runId}`,
  );

/** The app looks all the time while the Mac is awake. */
const awake = <E, R>(look: Effect.Effect<void, E, R>, minutes: number) =>
  TestClock.adjust("30 seconds").pipe(
    Effect.andThen(look),
    Effect.repeat({ times: minutes * 2 - 1 }),
  );

const reasonIn = ({ turnItems }: Effect.Success<ReturnType<typeof projection>>) =>
  turnItems.flatMap((item) => (item.type === "error" ? [item.failure.message] : [])).join("\n");

it.effect("an agent that never opens ends with a reason, and the next message is kept", () =>
  Effect.gen(function* () {
    const { cwd, silent, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      silent.add("every");
      yield* create(cwd);
      yield* send("First", "start_immediately");
      const worker = yield* Effect.forkScoped(runOnce);
      yield* send("Second", "queue_after_active");
      yield* look;
      yield* awake(look, 19);
      assert.deepEqual(
        (yield* projection()).runs.map(({ status }) => status),
        ["starting", "queued"],
      );
      yield* awake(look, 1);
      const ended = yield* projection();
      assert.equal(ended.runs[0]?.status, "failed");
      assert.equal(ended.runs[1]?.status, "queued");
      assert.include(reasonIn(ended), "did not start within 20 minutes");
      assert.deepEqual(yield* outbox(ended.runs[0]!.id), ["cancelled"]);
      // The step that hung is stopped, so a new message can start.
      assert.isNotNull(worker);
      silent.clear();
      yield* send("Third", "start_immediately");
      yield* Effect.forkScoped(runOnce);
      yield* until(({ runs }) => runs.some(({ status }) => status === "running"));
    }).pipe(Effect.provide(layer));
  }).pipe(Effect.scoped),
);

it.effect("a start whose work got lost ends after two minutes", () =>
  Effect.gen(function* () {
    const { cwd, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* create(cwd);
      yield* send("First", "start_immediately");
      const [run] = (yield* projection()).runs;
      yield* setOutbox(run!.id, "failed");
      yield* look;
      yield* awake(look, 2);
      const ended = yield* projection();
      assert.equal(ended.runs[0]?.status, "failed");
      assert.include(reasonIn(ended), "lost this turn before it started");
    }).pipe(Effect.provide(layer));
  }).pipe(Effect.scoped),
);

it.effect("a start behind a stuck step names that step", () =>
  Effect.gen(function* () {
    const { cwd, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* create(cwd);
      yield* send("First", "start_immediately");
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        INSERT INTO orchestration_v2_effect_outbox (effect_id, command_id, thread_id, effect_type,
          payload_json, status, attempt_count, available_at, created_at, updated_at)
        SELECT 'stuck', 'stuck', thread_id, 'checkpoint.capture', '{}', 'running', 1,
          available_at, created_at, updated_at
        FROM orchestration_v2_effect_outbox WHERE effect_type = 'provider-turn.start'`;
      assert.isFalse(yield* runOnce);
      yield* look;
      yield* awake(look, 20);
      assert.include(reasonIn(yield* projection()), "(checkpoint.capture)");
    }).pipe(Effect.provide(layer));
  }).pipe(Effect.scoped),
);

it.effect("a parent reads why its helper did not start", () =>
  Effect.gen(function* () {
    const { cwd, silent, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* create(cwd);
      yield* send("First", "start_immediately");
      yield* runOnce.pipe(Effect.forkScoped);
      yield* until(({ runs }) => runs[0]?.status === "running");
      const [parent] = (yield* projection()).runs;
      silent.add("every");
      yield* orchestrator.dispatch({
        type: "delegated_task.request",
        commandId: CommandId.make("delegate"),
        parentThreadId: THREAD,
        parentRunId: parent!.id,
        parentNodeId: parent!.rootNodeId!,
        task: "Look around",
        modelSelection: { instanceId: ACCOUNT, model: MODEL },
        completionWake: "always",
        runtimeMode: "full-access",
        interactionMode: "default",
        createdBy: "agent",
        creationSource: "mcp",
      });
      yield* Effect.forkScoped(runOnce);
      yield* look;
      yield* awake(look, 20);
      yield* until(({ subagents }) => subagents.some(({ status }) => status === "failed"));
      const [task] = (yield* projection()).subagents;
      assert.include(task?.result ?? "", "did not start within 20 minutes");
    }).pipe(Effect.provide(layer));
  }).pipe(Effect.scoped),
);
