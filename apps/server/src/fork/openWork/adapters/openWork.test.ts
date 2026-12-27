import { assert, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  PlanId,
  ProjectId,
  ProviderThreadId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2PlanStep,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProviderAdapter } from "@t3tools/provider-core/server/ProviderAdapter";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as EffectWorker from "../../../orchestration-v2/EffectWorker.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../../../orchestration-v2/ProjectionStore.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import { openWorkNote, turnsHandedOver, withOpenWork } from "./openWork.ts";

const FIRST = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "first" };
const SECOND = { instanceId: ProviderInstanceId.make("codex"), model: "second" };
const DRIVERS = {
  [FIRST.instanceId]: ProviderDriverKind.make("claudeAgent"),
  [SECOND.instanceId]: ProviderDriverKind.make("codex"),
};
const THREAD = ThreadId.make("thread:open-work");

/** The real orchestrator with two scripted providers that keep what each turn was given. */
const makeApp = Effect.gen(function* () {
  const cwd = yield* checkpointWorkspace("open-work");
  const turns: Array<McpToolkitSupport.ScriptedStartedTurn> = [];
  const adapterFor = ({ instanceId, model }: typeof FIRST): ProviderAdapter["Service"] => {
    const scripted = McpToolkitSupport.makeScriptedProviderAdapter({
      instanceId,
      driver: DRIVERS[instanceId]!,
      model,
      cwd,
      capabilities: ClaudeProviderCapabilities,
      turns,
    });
    return {
      ...scripted,
      openSession: (input) =>
        Effect.map(scripted.openSession(input), (session) => ({
          ...session,
          ensureThread: (thread) =>
            Effect.map(session.ensureThread(thread), (made) => ({
              ...made,
              id: ProviderThreadId.make(`${instanceId}:${made.id}`),
            })),
        })),
    };
  };
  const layer = McpToolkitSupport.makeMcpTestBaseLayer({
    prefix: "open-work-",
    name: "open-work",
    adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([
      adapterFor(FIRST),
      adapterFor(SECOND),
    ]),
  });
  return { cwd, turns, layer };
});

type Projection = Effect.Success<
  ReturnType<Orchestrator.OrchestratorV2["Service"]["getThreadProjection"]>
>;
const waitFor = Effect.fnUntraced(function* (isThere: (thread: Projection) => boolean) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const read = orchestrator.getThreadProjection(THREAD);
  const now = yield* read;
  if (isThere(now)) return now;
  yield* orchestrator.streamDomainEventsFrom(0).pipe(
    Stream.mapEffect(() => read),
    Stream.takeUntil(isThere),
    Stream.runDrain,
  );
  return yield* read;
});

const drain = EffectWorker.OrchestrationEffectWorkerV2.use((worker) => worker.drain());

const send = Effect.fnUntraced(function* (text: string, modelSelection: typeof FIRST) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "message.dispatch",
    commandId: CommandId.make(`send:${text}`),
    threadId: THREAD,
    messageId: MessageId.make(`message:${text}`),
    text,
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    modelSelection,
    createdBy: "user",
    creationSource: "web",
  });
  yield* drain;
  return yield* waitFor(({ providerTurns }) =>
    providerTurns.some(({ status }) => status === "running"),
  );
});

const step = (id: number, status: OrchestrationV2PlanStep["status"]) => ({
  id: String(id),
  text: `Move screen ${id}`,
  status,
});

const listOf = (
  { runs, providerTurns }: Projection,
  steps: ReadonlyArray<OrchestrationV2PlanStep>,
  now: DateTime.Utc,
): OrchestrationV2TurnItem => ({
  id: TurnItemId.make("item:list"),
  type: "todo_list",
  planId: PlanId.make("plan:list"),
  steps,
  threadId: THREAD,
  runId: runs.at(-1)!.id,
  nodeId: runs.at(-1)!.rootNodeId,
  providerThreadId: providerTurns.at(-1)!.providerThreadId,
  providerTurnId: providerTurns.at(-1)!.id,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 50,
  status: "completed",
  title: null,
  startedAt: now,
  completedAt: now,
  updatedAt: now,
});

const finish = Effect.fnUntraced(function* (started: McpToolkitSupport.ScriptedStartedTurn) {
  const thread = yield* waitFor(({ providerTurns }) =>
    providerTurns.some(({ status }) => status === "running"),
  );
  const { id, providerThreadId } = thread.providerTurns.find(({ status }) => status === "running")!;
  const run = thread.runs.at(-1)!;
  yield* Queue.offer(started.events, {
    type: "turn.terminal",
    driver: DRIVERS[run.providerInstanceId]!,
    providerThreadId,
    providerTurnId: id,
    runOrdinal: started.turn.runOrdinal,
    status: "completed",
    failure: null,
    threadDisposition: "reusable",
  });
  yield* waitFor(({ runs }) => runs.find((one) => one.id === run.id)?.status === "completed");
  yield* drain;
});

const begin = Effect.fnUntraced(function* (cwd: string) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create"),
    threadId: THREAD,
    projectId: ProjectId.make("project:open-work"),
    title: "Thread",
    modelSelection: FIRST,
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: cwd,
    createdBy: "user",
    creationSource: "web",
  });
  return yield* send("Move all screens", FIRST);
});

const delegate = Effect.fnUntraced(function* (parentRun: Projection["runs"][number]) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "delegated_task.request",
    commandId: CommandId.make("delegate"),
    parentThreadId: THREAD,
    parentRunId: parentRun.id,
    parentNodeId: parentRun.rootNodeId!,
    task: "Do screen 3",
    title: "Screen 3",
    completionWake: "always",
    modelSelection: FIRST,
    runtimeMode: "full-access",
    interactionMode: "default",
    createdBy: "agent",
    creationSource: "mcp",
  });
  return (yield* orchestrator.getThreadProjection(THREAD)).subagents[0]!;
});

const heardBy = (turns: ReadonlyArray<McpToolkitSupport.ScriptedStartedTurn>, model: string) =>
  turns
    .filter(({ turn }) => turn.threadId === THREAD && turn.modelSelection.model === model)
    .map(({ turn }) => turn.message.text);

it.effect("another model hears once which tasks are open and which delegates still run", () =>
  Effect.gen(function* () {
    const { cwd, turns, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      const begun = yield* begin(cwd);
      const list = listOf(
        begun,
        [step(1, "completed"), step(2, "pending"), step(3, "running")],
        yield* DateTime.now,
      );
      yield* Queue.offer(turns[0]!.events, {
        type: "turn_item.updated",
        driver: DRIVERS[FIRST.instanceId]!,
        turnItem: list,
      });
      yield* waitFor(({ turnItems }) => turnItems.some(({ type }) => type === "todo_list"));
      const helper = yield* delegate(begun.runs[0]!);
      yield* finish(turns[0]!);

      yield* send("Go on", SECOND);
      const [first] = heardBy(turns, SECOND.model);
      assert.include(
        first,
        "Task list: 1 of 3 done. Open:\n- [running] Move screen 3\n- [pending]",
      );
      assert.include(first, `- Screen 3 (taskId ${helper.id})`);
      assert.equal(first?.split(helper.id).length, 2);
      assert.isTrue(first?.endsWith("Go on"));

      yield* finish(turns.findLast(({ turn }) => turn.threadId === THREAD)!);
      yield* send("And then", SECOND);
      assert.deepEqual(heardBy(turns, SECOND.model).slice(1), ["And then"]);
    }).pipe(Effect.provide(layer));
  }),
);

// The room is 128 000 less a quarter for work and the message, so this leaves less than a note needs.
const LONG = `Go on ${"x".repeat(92_400)}`;

it.effect.each([
  { why: "there is too little room for the note", text: LONG, lookup: "works" },
  { why: "the note cannot be read", text: "Go on", lookup: "fails" },
])("another model still hears which delegate runs when $why", ({ text, lookup }) =>
  Effect.gen(function* () {
    const { cwd, turns, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      const helper = yield* delegate((yield* begin(cwd)).runs[0]!);
      yield* finish(turns[0]!);
      const store = yield* ProjectionStore.ProjectionStoreV2;
      const { getThreadRecords } = store;
      const failing: typeof getThreadRecords = (threadId, records, options) =>
        options?.turnItemTypes?.includes("todo_list")
          ? Effect.fail(new ProjectionStore.ProjectionStoreReadError({ threadId, cause: "test" }))
          : getThreadRecords(threadId, records, options);
      if (lookup === "fails") Object.assign(store, { getThreadRecords: failing });
      yield* send(text, SECOND);
      const [first] = heardBy(turns, SECOND.model);
      assert.notInclude(first, "Open work in this thread");
      assert.include(first, `Subagent: Screen 3 (taskId ${helper.id})\nAt work`);
    }).pipe(Effect.provide(layer));
  }),
);

it("says nothing when all is done, and cuts a long list after the step at work", () => {
  const thread = {
    runs: [{ id: "run", rootNodeId: "node" }],
    providerTurns: [{ id: "turn", providerThreadId: "provider" }],
  } as unknown as Projection;
  const now = DateTime.makeUnsafe(0);
  const run = thread.runs[0]!.id;
  const latest = new Map([[run, 0]]);
  assert.equal(openWorkNote([], [], latest), "");
  assert.equal(openWorkNote([listOf(thread, [step(1, "completed")], now)], [], latest), "");
  const steps = Array.from({ length: 234 }, (_, index) =>
    step(index + 1, index < 40 ? "completed" : index === 233 ? "running" : "pending"),
  );
  const note = openWorkNote([listOf(thread, steps, now)], [], latest);
  assert.include(
    note,
    "40 of 234 done. Open:\n- [running] Move screen 234\n- [pending] Move screen 41\n",
  );
  assert.include(note, '164 more: t3_thread_read({threadId:"thread:open-work"');
  assert.isBelow(note.length, 1_500);
});

const OWN = ProviderThreadId.make("provider");

it("leaves out a list that the handoff does not cover or that was taken back, and says how old one is", () => {
  const now = DateTime.makeUnsafe(0);
  const run = (id: string, ordinal: number, status: "completed" | "rolled_back" = "completed") => ({
    id: RunId.make(id),
    ordinal,
    status,
    providerThreadId: OWN,
  });
  const listIn = (id: string) => {
    const thread = {
      runs: [{ id, rootNodeId: "node" }],
      providerTurns: [{ id: "turn", providerThreadId: "provider" }],
    } as unknown as Projection;
    return listOf(thread, [step(1, "pending")], now);
  };
  const runs = [run("a", 1), run("b", 2), run("c", 3, "rolled_back"), run("d", 4), run("e", 5)];
  const covered = { coveredRunOrdinals: { from: 2, to: 5 } };
  const turns = turnsHandedOver(runs, [{ ...covered, fromProviderThreadIds: [OWN] }]);
  assert.equal(openWorkNote([listIn("a")], [], turns), "");
  assert.equal(openWorkNote([listIn("c")], [], turns), "");
  assert.include(
    openWorkNote([listIn("b")], [], turns),
    "Last changed 2 turn(s) before the latest",
  );
  assert.notInclude(openWorkNote([listIn("e")], [], turns), "Last changed");
  // The numbers of a fork merged back are the fork's runs, not this thread's.
  const merged = { ...covered, fromProviderThreadIds: [ProviderThreadId.make("fork")] };
  assert.equal(turnsHandedOver(runs, [merged]).size, 0);
});

it.effect("takes the note out of the room for the handoff, and shortens or drops it", () =>
  Effect.gen(function* () {
    const thread = {
      runs: [{ id: "run", rootNodeId: "node" }],
      providerTurns: [{ id: "turn", providerThreadId: "provider" }],
    } as unknown as Projection;
    const steps = Array.from({ length: 60 }, (_, index) =>
      step(index + 1, index === 59 ? "running" : "pending"),
    );
    const turnItems = [listOf(thread, steps, DateTime.makeUnsafe(0))];
    const within = (room: number, handedOver = true) =>
      withOpenWork({
        store: { getThreadRecords: () => Effect.succeed({ turnItems, subagents: [] }) } as never,
        threadId: THREAD,
        runs: Effect.succeed([
          { id: RunId.make("run"), ordinal: 1, status: "completed", providerThreadId: OWN },
        ]),
        handoffs: handedOver
          ? [{ coveredRunOrdinals: { from: 1, to: 1 }, fromProviderThreadIds: [OWN] }]
          : [],
        room,
      });
    const size = (note: string) => Buffer.byteLength(JSON.stringify(note));
    const wide = yield* within(64_000);
    assert.include(wide.note, "30 more:");
    assert.isAtMost(wide.room + size(wide.note), 64_000);
    const narrow = yield* within(5_000);
    assert.include(narrow.note, "[running] Move screen 60");
    assert.isAtMost(size(narrow.note), 1_250);
    assert.isAtMost(narrow.room + size(narrow.note), 5_000);
    assert.deepEqual(yield* within(3_000), { note: "", room: 3_000, named: [] });
    assert.deepEqual(yield* within(64_000, false), { note: "", room: 64_000, named: [] });
  }),
);
