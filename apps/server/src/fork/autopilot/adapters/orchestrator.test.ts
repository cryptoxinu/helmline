import { assert, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  ThreadId,
} from "@t3tools/contracts";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as EffectWorker from "../../../orchestration-v2/EffectWorker.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import { layerWorkers } from "../../compose.ts";

const DRIVER = ProviderDriverKind.make("claudeAgent");
const MODEL = "claude-test";
const FIRST = ProviderInstanceId.make("claudeAgent");
const SECOND = ProviderInstanceId.make("claude-second");
const THREAD = ThreadId.make("thread:autopilot");

const provider = (instanceId: ProviderInstanceId, displayName: string): ServerProvider => ({
  instanceId,
  driver: DRIVER,
  displayName,
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-01-01T00:00:00.000Z",
  models: [{ slug: MODEL, name: "Test", isCustom: false, capabilities: null }],
  slashCommands: [],
  skills: [],
  usageLimits: {
    checkedAt: "2026-01-01T00:00:00.000Z",
    windows: [{ id: "weekly", kind: "weekly", label: "Weekly", usedPercent: 20 }],
  },
});

/** The real orchestrator with two scripted accounts, and our work run by hand. */
const makeApp = Effect.fnUntraced(function* (switchAccountsAtLimit: boolean) {
  const cwd = yield* checkpointWorkspace("autopilot");
  const turns: Array<McpToolkitSupport.ScriptedStartedTurn> = [];
  const work = new Map<string, Effect.Effect<void>>();
  const adapterFor = (instanceId: ProviderInstanceId) =>
    McpToolkitSupport.makeScriptedProviderAdapter({
      instanceId,
      driver: DRIVER,
      model: MODEL,
      cwd,
      capabilities: ClaudeProviderCapabilities,
      turns,
    });
  const layerRegistry = Layer.effect(
    ProviderRegistry.ProviderRegistry,
    Effect.map(ProviderRegistry.ProviderRegistry, (base) =>
      ProviderRegistry.ProviderRegistry.of({
        ...base,
        getProviders: Effect.succeed([provider(FIRST, "Work"), provider(SECOND, "Home")]),
      }),
    ),
  ).pipe(Layer.provide(ProviderRegistry.layerEmpty));
  const layerScheduler = Layer.succeed(Scheduler.Scheduler, {
    register: <E, R>(name: string, task: Effect.Effect<void, E, R>) =>
      Effect.map(Effect.context<R>(), (context) => {
        work.set(name, task.pipe(Effect.provideContext(context), Effect.orDie));
      }),
  });
  const layer = layerWorkers.pipe(
    Layer.provide(Layer.merge(layerScheduler, layerRegistry)),
    Layer.provideMerge(
      McpToolkitSupport.makeMcpTestBaseLayer({
        prefix: "autopilot-",
        name: "autopilot",
        adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([
          adapterFor(FIRST),
          adapterFor(SECOND),
        ]),
        settings: {
          switchAccountsAtLimit,
          providerInstances: {
            [FIRST]: { driver: DRIVER, enabled: true },
            [SECOND]: { driver: DRIVER, enabled: true },
          },
        },
      }),
    ),
  );
  return { cwd, turns, work, layer };
});

const startThread = Effect.fnUntraced(function* (cwd: string) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create"),
    threadId: THREAD,
    projectId: ProjectId.make("project:autopilot"),
    title: "Thread",
    modelSelection: { instanceId: FIRST, model: MODEL },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: cwd,
    createdBy: "user",
    creationSource: "web",
  });
  yield* orchestrator.dispatch({
    type: "message.dispatch",
    commandId: CommandId.make("start"),
    threadId: THREAD,
    messageId: MessageId.make("message:start"),
    text: "Fix the build",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "user",
    creationSource: "web",
  });
});

const waitFor = Effect.fnUntraced(function* (
  isThere: (
    thread: Effect.Success<
      ReturnType<Orchestrator.OrchestratorV2["Service"]["getThreadProjection"]>
    >,
  ) => boolean,
) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const read = orchestrator.getThreadProjection(THREAD);
  if (isThere(yield* read)) return;
  yield* orchestrator.streamDomainEventsFrom(0).pipe(
    Stream.mapEffect(() => read),
    Stream.takeUntil(isThere),
    Stream.runDrain,
  );
});

/** The provider ends the running turn because the account is empty for the next hour. */
const hitLimit = Effect.fnUntraced(function* (started: McpToolkitSupport.ScriptedStartedTurn) {
  yield* waitFor(({ providerTurns }) => providerTurns.some(({ status }) => status === "running"));
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const [providerTurn] = (yield* orchestrator.getThreadProjection(THREAD)).providerTurns;
  assert.isDefined(providerTurn);
  const now = yield* DateTime.now;
  yield* Queue.offer(started.events, {
    type: "provider_turn.updated",
    driver: DRIVER,
    providerTurn: { ...providerTurn, status: "failed", completedAt: now },
  });
  yield* Queue.offer(started.events, {
    type: "turn.terminal",
    driver: DRIVER,
    providerThreadId: providerTurn.providerThreadId,
    providerTurnId: providerTurn.id,
    runOrdinal: started.turn.runOrdinal,
    failureItemOrdinal: 1,
    status: "failed",
    failure: {
      class: "usage_limit",
      message: "Usage limit reached.",
      code: null,
      retryable: null,
      resetAt: DateTime.formatIso(DateTime.add(now, { hours: 1 })),
    },
    threadDisposition: "reusable",
  });
  yield* waitFor(({ runs }) => runs[0]?.status === "failed");
});

it.effect.each([
  { isOn: true, accounts: [FIRST, SECOND] },
  { isOn: false, accounts: [FIRST] },
])("a thread that hits its limit runs on $accounts when switching is $isOn", ({ isOn, accounts }) =>
  Effect.gen(function* () {
    const { cwd, turns, work, layer } = yield* makeApp(isOn);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const worker = yield* EffectWorker.OrchestrationEffectWorkerV2;
      yield* startThread(cwd);
      yield* worker.drain();
      const [first] = turns;
      assert.isDefined(first);
      yield* hitLimit(first);
      yield* worker.drain();

      const look = work.get("autopilot");
      assert.isDefined(look);
      yield* look;
      yield* worker.drain();
      // The second look finds the thread running and leaves it alone.
      yield* look;
      yield* worker.drain();

      const thread = yield* orchestrator.getThreadProjection(THREAD);
      assert.deepEqual(
        thread.runs.map((run) => run.modelSelection),
        accounts.map((instanceId) => ({ instanceId, model: MODEL })),
      );
      assert.lengthOf(turns, accounts.length);
      const written = JSON.stringify(thread.turnItems);
      assert.equal(written.includes("Work reached its limit. Continuing with Home."), isOn);
    }).pipe(Effect.provide(layer));
  }),
);
