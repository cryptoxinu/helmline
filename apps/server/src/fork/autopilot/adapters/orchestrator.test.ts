import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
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

const provider = (
  instanceId: ProviderInstanceId,
  displayName: string,
  model = MODEL,
): ServerProvider => ({
  instanceId,
  driver: DRIVER,
  displayName,
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-01-01T00:00:00.000Z",
  models: [{ slug: model, name: "Test", isCustom: false, capabilities: null }],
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
  /** `afterRead` runs once, between autopilot's choice and its second look. */
  const accounts = {
    list: [provider(FIRST, "Work"), provider(SECOND, "Home")],
    afterRead: Effect.void as Effect.Effect<void>,
  };
  const getProviders = Effect.suspend(() => {
    const { list, afterRead } = accounts;
    accounts.afterRead = Effect.void;
    return Effect.as(afterRead, list);
  });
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
        getProviders,
      }),
    ),
  ).pipe(Layer.provide(ProviderRegistry.layerEmpty));
  const layerScheduler = Layer.succeed(Scheduler.Scheduler, {
    register: <E, R>(name: string, task: Effect.Effect<void, E, R>) =>
      Effect.map(Effect.context<R>(), (context) => {
        work.set(name, task.pipe(Effect.provideContext(context), Effect.orDie));
      }),
  });
  const layerThisMac = Layer.succeed(ServerEnvironment.ServerEnvironmentIdentity, {
    getEnvironmentId: Effect.succeed(EnvironmentId.make("mac")),
  });
  const layer = layerWorkers.pipe(
    Layer.provide(Layer.mergeAll(layerScheduler, layerRegistry, layerThisMac)),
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
  return { cwd, turns, work, accounts, layer };
});

const startThread = Effect.fnUntraced(function* (
  cwd: string,
  interactionMode: "default" | "plan" = "default",
) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create"),
    threadId: THREAD,
    projectId: ProjectId.make("project:autopilot"),
    title: "Thread",
    modelSelection: { instanceId: FIRST, model: MODEL },
    runtimeMode: "full-access",
    interactionMode,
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

type Projection = Effect.Success<
  ReturnType<Orchestrator.OrchestratorV2["Service"]["getThreadProjection"]>
>;

const waitFor = Effect.fnUntraced(function* (
  threadId: ThreadId,
  isThere: (thread: Projection) => boolean,
) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const read = orchestrator.getThreadProjection(threadId);
  if (isThere(yield* read)) return;
  yield* orchestrator.streamDomainEventsFrom(0).pipe(
    Stream.mapEffect(() => read),
    Stream.takeUntil(isThere),
    Stream.runDrain,
  );
});

const isRunning = ({ providerTurns }: Projection) =>
  providerTurns.some(({ status }) => status === "running");

/** The provider ends the running turn because the account is empty for the next hour. */
const hitLimit = Effect.fnUntraced(function* (started: McpToolkitSupport.ScriptedStartedTurn) {
  const { threadId } = started.turn;
  yield* waitFor(threadId, isRunning);
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const [providerTurn] = (yield* orchestrator.getThreadProjection(threadId)).providerTurns;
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
  yield* waitFor(threadId, ({ runs }) => runs[0]?.status === "failed");
});

const finish = Effect.fnUntraced(function* (started: McpToolkitSupport.ScriptedStartedTurn) {
  const { threadId } = started.turn;
  yield* waitFor(threadId, isRunning);
  const { providerTurns } = yield* (yield* Orchestrator.OrchestratorV2).getThreadProjection(
    threadId,
  );
  const providerTurn = providerTurns.find(({ status }) => status === "running");
  assert.isDefined(providerTurn);
  yield* Queue.offer(started.events, {
    type: "provider_turn.updated",
    driver: DRIVER,
    providerTurn: { ...providerTurn, status: "completed", completedAt: yield* DateTime.now },
  });
  yield* Queue.offer(started.events, {
    type: "turn.terminal",
    driver: DRIVER,
    providerThreadId: providerTurn.providerThreadId,
    providerTurnId: providerTurn.id,
    runOrdinal: started.turn.runOrdinal,
    status: "completed",
    threadDisposition: "reusable",
  });
  yield* waitFor(threadId, ({ runs }) => runs.some(({ status }) => status === "completed"));
});

const drain = EffectWorker.OrchestrationEffectWorkerV2.use((worker) => worker.drain());

const accountsUsed = Effect.fnUntraced(function* (threadId: ThreadId) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const { runs } = yield* orchestrator.getThreadProjection(threadId);
  return runs.map(({ modelSelection }) => modelSelection.instanceId);
});

/** What a person may do to the thread around the moment its limit lands. */
const actions = {
  nothing: (_thread: Projection) => Effect.void,
  stops: (thread: Projection) =>
    Orchestrator.OrchestratorV2.use((orchestrator) =>
      orchestrator.dispatch({
        type: "run.interrupt",
        commandId: CommandId.make("stop"),
        threadId: THREAD,
        runId: thread.runs[0]!.id,
      }),
    ),
  settles: (_thread: Projection) =>
    Orchestrator.OrchestratorV2.use((orchestrator) =>
      orchestrator.dispatch({
        type: "thread.settle",
        commandId: CommandId.make("settle"),
        threadId: THREAD,
      }),
    ),
};

it.effect.each([
  { isOn: true, before: "nothing", after: "nothing", accounts: [FIRST, SECOND] },
  { isOn: false, before: "nothing", after: "nothing", accounts: [FIRST] },
  { isOn: true, before: "stops", after: "nothing", accounts: [FIRST] },
  { isOn: true, before: "nothing", after: "settles", accounts: [FIRST] },
] as const)(
  "switching $isOn, a person $before before the limit and $after after it: $accounts",
  ({ isOn, before, after, accounts }) =>
    Effect.gen(function* () {
      const { cwd, turns, work, layer } = yield* makeApp(isOn);
      yield* Effect.gen(function* () {
        const orchestrator = yield* Orchestrator.OrchestratorV2;
        const thread = orchestrator.getThreadProjection(THREAD);
        yield* startThread(cwd);
        yield* drain;
        yield* waitFor(THREAD, isRunning);
        yield* actions[before](yield* thread);
        yield* hitLimit(turns[0]!);
        yield* drain;
        yield* actions[after](yield* thread);

        const look = work.get("autopilot")!;
        yield* look;
        yield* drain;
        // The second look finds the thread running and leaves it alone.
        yield* look;
        yield* drain;

        assert.deepEqual(yield* accountsUsed(THREAD), [...accounts]);
        assert.lengthOf(turns, accounts.length);
        const written = JSON.stringify((yield* thread).turnItems);
        const hasMoved = accounts.length === 2;
        assert.equal(written.includes("Work reached its limit. Continuing with Home."), hasMoved);
      }).pipe(Effect.provide(layer));
    }),
);

it.effect.each([
  { parent: "waits", accounts: [FIRST, SECOND] },
  { parent: "is archived", accounts: [FIRST] },
  { parent: "is archived once an account is chosen", accounts: [FIRST] },
] as const)("a subagent at its limit whose parent $parent runs on $accounts", (row) =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(true);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* startThread(cwd);
      yield* drain;
      yield* waitFor(THREAD, isRunning);
      const [run] = (yield* orchestrator.getThreadProjection(THREAD)).runs;
      yield* orchestrator.dispatch({
        type: "delegated_task.request",
        commandId: CommandId.make("delegate"),
        parentThreadId: THREAD,
        parentRunId: run!.id,
        parentNodeId: run!.rootNodeId!,
        task: "Review the change",
        modelSelection: { instanceId: FIRST, model: MODEL },
        runtimeMode: "full-access",
        interactionMode: "default",
        completionWake: "always",
        createdBy: "agent",
        creationSource: "mcp",
      });
      yield* drain;
      const child = turns.find(({ turn }) => turn.threadId !== THREAD)!;
      yield* hitLimit(child);
      yield* drain;
      const archive = orchestrator
        .dispatch({
          type: "thread.archive",
          commandId: CommandId.make("archive"),
          threadId: THREAD,
        })
        .pipe(Effect.asVoid, Effect.orDie);
      if (row.parent === "is archived") yield* archive;
      if (row.parent === "is archived once an account is chosen") accounts.afterRead = archive;
      yield* work.get("autopilot")!;
      yield* drain;

      assert.deepEqual(yield* accountsUsed(child.turn.threadId), [...row.accounts]);
      const [task] = (yield* orchestrator.getThreadProjection(THREAD)).subagents;
      if (row.parent === "waits") assert.equal(task?.status, "running");
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a thread stays when its resuming is cancelled just after an account was chosen", () =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(true);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* startThread(cwd);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      const { runs } = yield* orchestrator.getThreadProjection(THREAD);
      const { usageLimitResetAt } = (yield* orchestrator.getThreadShell(THREAD))!;
      accounts.afterRead = orchestrator
        .dispatch({
          type: "thread.metadata.update",
          commandId: CommandId.make("cancel"),
          threadId: THREAD,
          limitRecovery: { runId: runs[0]!.id, resetAt: usageLimitResetAt!, autoResume: false },
        })
        .pipe(Effect.asVoid, Effect.orDie);
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [FIRST]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a message that waits goes along to the new account, with its own settings", () =>
  Effect.gen(function* () {
    const { cwd, turns, work, layer } = yield* makeApp(true);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* startThread(cwd);
      yield* drain;
      yield* waitFor(THREAD, isRunning);
      const options = [{ id: "effort", value: "high" }];
      yield* orchestrator.dispatch({
        type: "message.dispatch",
        commandId: CommandId.make("later"),
        threadId: THREAD,
        messageId: MessageId.make("message:later"),
        text: "Then the docs",
        attachments: [],
        modelSelection: { instanceId: FIRST, model: MODEL, options },
        dispatchMode: { type: "queue_after_active" },
        createdBy: "user",
        creationSource: "web",
      });
      yield* hitLimit(turns[0]!);
      yield* drain;
      yield* work.get("autopilot")!;
      yield* drain;
      yield* finish(turns[1]!);
      yield* drain;
      yield* waitFor(THREAD, ({ runs }) => runs.every(({ status }) => status !== "queued"));
      yield* drain;
      assert.lengthOf(turns, 3);
      assert.deepEqual(turns[2]!.turn.modelSelection, { instanceId: SECOND, model: MODEL, options });
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a thread stays when the chosen account stops offering its model", () =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(true);
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      accounts.afterRead = Effect.sync(() => {
        accounts.list = [provider(FIRST, "Work"), provider(SECOND, "Home", "claude-other")];
      });
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [FIRST]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect.each([
  { canPlan: true, accounts: [FIRST, SECOND] },
  { canPlan: false, accounts: [FIRST] },
] as const)("a thread that plans, and a second account that can plan: $canPlan", (row) =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(true);
    accounts.list = [
      provider(FIRST, "Work"),
      { ...provider(SECOND, "Home"), showInteractionModeToggle: row.canPlan },
    ];
    yield* Effect.gen(function* () {
      yield* startThread(cwd, "plan");
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [...row.accounts]);
    }).pipe(Effect.provide(layer));
  }),
);
