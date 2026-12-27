import { assert, it } from "@effect/vitest";
import { CommandId, MessageId, PlanId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { steerText } from "@t3tools/fork-core/steer";
import type { ProviderAdapter } from "@t3tools/provider-core/server/ProviderAdapter";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as EffectWorker from "../../../orchestration-v2/EffectWorker.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import { makeSweep } from "../sweep.ts";
import * as Inbox from "./orchestrator.ts";

const DRIVER = ProviderDriverKind.make("claudeAgent");
const ACCOUNT = ProviderInstanceId.make("claudeAgent");
const MODEL = "claude-test";
const THREAD = ThreadId.make("thread:inbox");
type Threads = ThreadManagement.ThreadManagementService;

/** The real orchestrator with a scripted agent that writes down what reaches it in its turn. */
const makeApp = Effect.gen(function* () {
  const cwd = yield* checkpointWorkspace("inbox");
  const heard: string[] = [];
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
      Effect.map(scripted.openSession(input), (session) => ({
        ...session,
        steerTurn: ({ message }) => Effect.sync(() => void heard.push(message.text)),
      })),
  };
  const layerScheduler = Layer.succeed(Scheduler.Scheduler, {
    register: <E, R>(name: string, task: Effect.Effect<void, E, R>) =>
      Effect.map(Effect.context<R>(), (context) => {
        work.set(name, task.pipe(Effect.provideContext(context), Effect.orDie));
      }),
  });
  const layerBase = McpToolkitSupport.makeMcpTestBaseLayer({
    prefix: "inbox-",
    name: "inbox",
    adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([adapter]),
  });
  const makeLayer = (layerThreads: Layer.Layer<Threads, never, Threads>) =>
    Inbox.layer(makeSweep).pipe(
      Layer.provide(layerScheduler),
      Layer.provide(layerThreads),
      Layer.provideMerge(layerBase),
    );
  const layer = makeLayer(
    Layer.effect(
      ThreadManagement.ThreadManagementService,
      ThreadManagement.ThreadManagementService,
    ),
  );
  return { cwd, heard, look: Effect.suspend(() => work.get("inbox")!), layer, makeLayer };
});

const drain = EffectWorker.OrchestrationEffectWorkerV2.use((worker) => worker.drain());

const startThread = Effect.fnUntraced(function* (cwd: string) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create"),
    threadId: THREAD,
    projectId: ProjectId.make("project:inbox"),
    title: "Thread",
    modelSelection: { instanceId: ACCOUNT, model: MODEL },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: cwd,
    createdBy: "user",
    creationSource: "web",
  });
  yield* send("Fix the build", "start_immediately");
  yield* drain;
  yield* orchestrator.streamDomainEventsFrom(0).pipe(
    Stream.mapEffect(() => orchestrator.getThreadProjection(THREAD)),
    Stream.takeUntil(({ providerTurns }) =>
      providerTurns.some(({ status }) => status === "running"),
    ),
    Stream.runDrain,
  );
});

const send = (
  text: string,
  type: "start_immediately" | "queue_after_active" = "queue_after_active",
  from: { senderThreadId: ThreadId } | null = null,
  model = MODEL,
  explicitQueue = false,
) =>
  Orchestrator.OrchestratorV2.use((orchestrator) =>
    orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make(`send:${text}`),
      threadId: THREAD,
      messageId: MessageId.make(`message:${text}`),
      text,
      attachments: [],
      dispatchMode: { type },
      ...(explicitQueue ? { explicitQueue: true as const } : {}),
      modelSelection: { instanceId: ACCOUNT, model },
      ...(from === null
        ? { createdBy: "user", creationSource: "web" }
        : { createdBy: "agent", creationSource: "mcp", ...from }),
    }),
  );

const queued = Orchestrator.OrchestratorV2.use((orchestrator) =>
  Effect.map(orchestrator.getThreadProjection(THREAD), ({ runs, messages }) =>
    runs
      .filter(({ status }) => status === "queued")
      .map((run) => messages.find(({ id }) => id === run.userMessageId)?.text),
  ),
);

it.effect("waiting messages join the running turn, the person's first, and the turn goes on", () =>
  Effect.gen(function* () {
    const { cwd, heard, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* TestClock.adjust("10 minutes");
      yield* send("Report", undefined, { senderThreadId: ThreadId.make("thread:other") });
      yield* send("Also check the login page");
      yield* look;
      assert.lengthOf(yield* queued, 2);

      yield* TestClock.adjust("3 minutes");
      yield* look;
      yield* drain;
      assert.deepEqual(yield* queued, []);
      assert.lengthOf(heard, 2);
      assert.equal(heard[0], steerText("Also check the login page"));
      assert.match(heard[1]!, /does not replace it.*thread:other.*not the user.*Report$/s);

      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const { runs, messages } = yield* orchestrator.getThreadProjection(THREAD);
      assert.equal(runs[0]?.status, "running");
      assert.isTrue(messages.some(({ text }) => text === "Also check the login page"));
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a message for another model waits for its own turn, without being offered", () =>
  Effect.gen(function* () {
    const { cwd, heard, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* send("With the other model", undefined, null, "claude-other");
      yield* TestClock.adjust("2 minutes");
      yield* look;
      yield* drain;
      assert.deepEqual(heard, []);
      assert.deepEqual(yield* queued, ["With the other model"]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("notices a message that is sent after the app started", () =>
  Effect.gen(function* () {
    const { cwd, heard, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* look;
      yield* startThread(cwd);
      yield* send("One more thing");
      yield* TestClock.adjust("1 minute");
      yield* Effect.yieldNow.pipe(
        Effect.andThen(look),
        Effect.andThen(drain),
        Effect.repeat({ until: () => heard.length > 0, times: 100 }),
      );
      assert.deepEqual(heard, [steerText("One more thing")]);
      assert.deepEqual(yield* queued, []);
    }).pipe(Effect.provide(layer));
  }),
);

it("building a plan is a turn of its own, or the plan would stay open", () => {
  const sourcePlanRef = { threadId: THREAD, planId: PlanId.make("plan:one") };
  assert.isTrue(Inbox.isMoreThanWords({ sourcePlanRef }));
  assert.isFalse(Inbox.isMoreThanWords({}));
});

it.effect("your Queue and what follows it wait, and no agent keeps the turn going meanwhile", () =>
  Effect.gen(function* () {
    const { cwd, heard, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* send("Later", "queue_after_active", null, MODEL, true);
      yield* send("Also later");
      yield* send("Progress", "queue_after_active", {
        senderThreadId: ThreadId.make("thread:helper"),
      });
      yield* TestClock.adjust("10 minutes");
      yield* look;
      yield* drain;
      assert.deepEqual(yield* queued, ["Later", "Also later", "Progress"]);
      assert.deepEqual(heard, []);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a command waits for its own turn, and what was sent after it stays behind it", () =>
  Effect.gen(function* () {
    const { cwd, heard, look, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* send("Before the review");
      yield* send("/review");
      yield* send("After the review");
      yield* TestClock.adjust("3 minutes");
      yield* look;
      yield* drain;
      assert.deepEqual(yield* queued, ["/review", "After the review"]);
      assert.deepEqual(heard, [steerText("Before the review")]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a message sent while the listener is away is found once it listens again", () =>
  Effect.gen(function* () {
    const { cwd, heard, look, makeLayer } = yield* makeApp;
    let isFirst = true;
    const layerInterrupted = Layer.effect(
      ThreadManagement.ThreadManagementService,
      Effect.map(ThreadManagement.ThreadManagementService, (threads) => ({
        ...threads,
        streamDomainEvents: Stream.suspend(() => {
          if (!isFirst) return threads.streamDomainEvents;
          isFirst = false;
          return Stream.fail(
            new Orchestrator.OrchestratorProjectionError({ threadId: THREAD, cause: "lost" }),
          );
        }),
      })),
    );
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* look;
      yield* send("One more thing");
      yield* look;
      yield* TestClock.adjust("2 minutes");
      yield* Effect.yieldNow.pipe(
        Effect.andThen(look),
        Effect.andThen(drain),
        Effect.repeat({ until: () => heard.length > 0, times: 100 }),
      );
      assert.deepEqual(heard, [steerText("One more thing")]);
    }).pipe(Effect.provide(makeLayer(layerInterrupted)));
  }),
);
