// The real orchestrator with scripted accounts, for the tests of what autopilot does to a thread.
import { assert } from "@effect/vitest";
import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import { CodexProviderCapabilities } from "../../../orchestration-v2/Adapters/CodexAdapterSupport.ts";
import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
import * as EffectWorker from "../../../orchestration-v2/EffectWorker.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import * as ServerSettings from "../../../serverSettings.ts";

export const DRIVER = ProviderDriverKind.make("claudeAgent");
export const MODEL = "claude-test";
export const FIRST = ProviderInstanceId.make("claudeAgent");
export const SECOND = ProviderInstanceId.make("claude-second");
/** The accounts of another company. */
export const OTHER = ProviderInstanceId.make("codex");
export const OTHER_SECOND = ProviderInstanceId.make("codex-second");
export const OTHER_DRIVER = ProviderDriverKind.make("codex");
export const THREAD = ThreadId.make("thread:autopilot");

export const provider = (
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

const scriptedAccount = (
  account: Pick<
    Parameters<typeof McpToolkitSupport.makeScriptedProviderAdapter>[0],
    "instanceId" | "driver" | "cwd" | "turns"
  >,
) => {
  const capabilities =
    account.driver === DRIVER ? ClaudeProviderCapabilities : CodexProviderCapabilities;
  const adapter = McpToolkitSupport.makeScriptedProviderAdapter({
    ...account,
    model: MODEL,
    capabilities,
  });
  // As Claude's and Codex's own adapters do it.
  const openSession: typeof adapter.openSession = (input) =>
    Effect.map(adapter.openSession(input), (session) => ({
      ...session,
      resumeTurn: (turn) => session.startTurn(ProviderAdapter.resumeTurnInput(turn)),
    }));
  return { ...adapter, openSession };
};

/** The real orchestrator with two scripted accounts, and our work run by hand. */
export const makeApp = Effect.fnUntraced(function* <A, E, R>(
  /** Our work, from the composition that the app runs. */
  workers: Layer.Layer<A, E, R>,
  switchAccountsAtLimit: boolean,
  /** What the person chose for other companies; nothing leaves the default. */
  companies: { readonly switchProvidersAtLimit?: boolean } = {},
  /** What autopilot still believes, when the person changed it a moment ago. */
  believed: { switchAccountsAtLimit?: boolean; switchProvidersAtLimit?: boolean } = {},
  /** Accounts with the same key keep their conversations in one folder. */
  continuationKeys: Readonly<Record<string, string>> = {},
) {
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
  const adapterFor = (instanceId: ProviderInstanceId, driver = DRIVER) =>
    scriptedAccount({ instanceId, driver, cwd, turns });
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
  const settings = {
    switchAccountsAtLimit,
    ...companies,
    providerInstances: {
      [FIRST]: { driver: DRIVER, enabled: true },
      [SECOND]: { driver: DRIVER, enabled: true },
      [OTHER]: { driver: OTHER_DRIVER, enabled: true },
      [OTHER_SECOND]: { driver: OTHER_DRIVER, enabled: true },
    },
  };
  const layerBelieved = ServerSettings.layerTest({ ...settings, ...believed });
  const layer = workers.pipe(
    Layer.provide(Layer.mergeAll(layerScheduler, layerRegistry, layerThisMac, layerBelieved)),
    Layer.provideMerge(
      McpToolkitSupport.makeMcpTestBaseLayer({
        prefix: "autopilot-",
        name: "autopilot",
        adapterRegistry: ProviderAdapterRegistry.layerFromAdapters(
          [
            adapterFor(FIRST),
            adapterFor(SECOND),
            adapterFor(OTHER, OTHER_DRIVER),
            adapterFor(OTHER_SECOND, OTHER_DRIVER),
          ],
          { continuationKeys },
        ),
        settings,
      }),
    ),
  );
  return { cwd, turns, work, accounts, layer };
});

export const startThread = Effect.fnUntraced(function* (
  cwd: string,
  interactionMode: "default" | "plan" = "default",
  instanceId = FIRST,
) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create"),
    threadId: THREAD,
    projectId: ProjectId.make("project:autopilot"),
    title: "Thread",
    modelSelection: { instanceId, model: MODEL },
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

export type Projection = Effect.Success<
  ReturnType<Orchestrator.OrchestratorV2["Service"]["getThreadProjection"]>
>;

export const waitFor = Effect.fnUntraced(function* (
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

export const isRunning = ({ providerTurns }: Projection) =>
  providerTurns.some(({ status }) => status === "running");

/** The provider ends the running turn because the account is empty for the next hour. */
export const hitLimit = Effect.fnUntraced(function* (
  started: McpToolkitSupport.ScriptedStartedTurn,
) {
  const { threadId, providerThread } = started.turn;
  const { driver } = providerThread;
  yield* waitFor(threadId, isRunning);
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const [providerTurn] = (yield* orchestrator.getThreadProjection(threadId)).providerTurns;
  assert.isDefined(providerTurn);
  const now = yield* DateTime.now;
  yield* Queue.offer(started.events, {
    type: "provider_turn.updated",
    driver,
    providerTurn: { ...providerTurn, status: "failed", completedAt: now },
  });
  yield* Queue.offer(started.events, {
    type: "turn.terminal",
    driver,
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

export const finish = Effect.fnUntraced(function* (started: McpToolkitSupport.ScriptedStartedTurn) {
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
    failure: null,
    threadDisposition: "reusable",
  });
  yield* waitFor(threadId, ({ runs }) => runs.some(({ status }) => status === "completed"));
});

/** The provider says that it stopped the turn, as it was told to. */
export const answerStop = Effect.fnUntraced(function* (
  started: McpToolkitSupport.ScriptedStartedTurn,
) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const [providerTurn] = (yield* orchestrator.getThreadProjection(started.turn.threadId))
    .providerTurns;
  assert.isDefined(providerTurn);
  yield* Queue.offer(started.events, {
    type: "turn.terminal",
    driver: DRIVER,
    providerThreadId: providerTurn.providerThreadId,
    providerTurnId: providerTurn.id,
    runOrdinal: started.turn.runOrdinal,
    status: "interrupted",
    failure: null,
    threadDisposition: "reusable",
  });
});

export const drain = EffectWorker.OrchestrationEffectWorkerV2.use((worker) => worker.drain());

export const accountsUsed = Effect.fnUntraced(function* (threadId: ThreadId) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const { runs } = yield* orchestrator.getThreadProjection(threadId);
  return runs.map(({ modelSelection }) => modelSelection.instanceId);
});
