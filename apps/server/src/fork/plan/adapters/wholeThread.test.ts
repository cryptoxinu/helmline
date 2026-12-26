import { assert, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  NodeId,
  PlanId,
  ProjectId,
  ProviderTurnId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { buildOrder } from "@t3tools/fork-core/planBuild";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as EffectWorker from "../../../orchestration-v2/EffectWorker.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";

const THREAD = ThreadId.make("thread:whole-plan");
const driver = ProviderDriverKind.make("claudeAgent");
const modelSelection = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "one" };
const markdown = "# Door\n\n1. Frame\n2. Door\n";

type Started = McpToolkitSupport.ScriptedStartedTurn;

const read = Orchestrator.OrchestratorV2.use((orchestrator) =>
  orchestrator.getThreadProjection(THREAD),
);
type Projection = Effect.Success<typeof read>;

const waitFor = Effect.fnUntraced(function* (isThere: (thread: Projection) => boolean) {
  if (isThere(yield* read)) return;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.streamDomainEventsFrom(0).pipe(
    Stream.mapEffect(() => read),
    Stream.takeUntil(isThere),
    Stream.runDrain,
  );
});

const drain = EffectWorker.OrchestrationEffectWorkerV2.use((worker) => worker.drain());

/** A person says something, and the agent's turn begins. */
const say = Effect.fnUntraced(function* (turns: ReadonlyArray<Started>, text: string) {
  const count = turns.length;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "message.dispatch",
    commandId: CommandId.make(`say ${count}`),
    threadId: THREAD,
    messageId: MessageId.make(`message:${count}`),
    text,
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "user",
    creationSource: "web",
  });
  yield* drain;
  yield* waitFor(({ providerTurns }) => providerTurns.some(({ status }) => status === "running"));
  return turns[count]!;
});

type End = "completed" | "interrupted";

/** The agent calls its plan active from the first words on, as Codex does, and then the writing ends. */
const writePlan = Effect.fnUntraced(function* ({ turn, events }: Started, id: string, end: End) {
  const now = yield* DateTime.now;
  const planId = PlanId.make(id);
  const { threadId, runId } = turn;
  const nodeId = NodeId.make(turn.rootNodeId);
  yield* Queue.offer(events, {
    type: "plan.updated",
    driver,
    plan: {
      id: planId,
      threadId,
      runId,
      nodeId,
      kind: "proposed_plan",
      status: "active",
      markdown,
    },
  });
  yield* Queue.offer(events, {
    type: "turn_item.updated",
    driver,
    turnItem: {
      id: TurnItemId.make(`item:${id}`),
      threadId,
      runId,
      nodeId,
      providerThreadId: turn.providerThread.id,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: turn.runOrdinal * 100 + 1,
      status: end,
      title: null,
      startedAt: now,
      completedAt: now,
      updatedAt: now,
      type: "proposed_plan",
      planId,
      markdown,
      streaming: false,
    },
  });
});

const endTurn = Effect.fnUntraced(function* ({ turn, events }: Started, status: End) {
  yield* Queue.offer(events, {
    type: "turn.terminal",
    driver,
    providerThreadId: turn.providerThread.id,
    providerTurnId: ProviderTurnId.make(`provider-turn:${turn.attemptId}`),
    runOrdinal: turn.runOrdinal,
    status,
    failure: null,
    threadDisposition: "reusable",
  });
  yield* waitFor(({ runs }) => runs.find(({ id }) => id === turn.runId)?.status === status);
  // What is done after a turn comes before the next one.
  yield* drain;
});

/** The plans as `name status built,steps`. */
const plans = Effect.map(read, (thread) =>
  thread.plans.flatMap((plan) =>
    plan.kind === "proposed_plan"
      ? [[plan.id, plan.status, ...(plan.builtParts ?? []).flatMap(({ steps }) => steps)].join(" ")]
      : [],
  ),
);

it.effect("a plan is written, replaced, cut off, and built in parts", () =>
  Effect.gen(function* () {
    const cwd = yield* checkpointWorkspace("whole-plan");
    const turns: Array<Started> = [];
    const layer = McpToolkitSupport.makeMcpTestBaseLayer({
      prefix: "whole-plan-",
      name: "whole-plan",
      adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([
        McpToolkitSupport.makeScriptedProviderAdapter({
          ...modelSelection,
          driver,
          cwd,
          capabilities: ClaudeProviderCapabilities,
          turns,
        }),
      ]),
      settings: {
        providerInstances: { [modelSelection.instanceId]: { driver, enabled: true } },
      },
    });
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* orchestrator.dispatch({
        type: "thread.create",
        commandId: CommandId.make("create"),
        threadId: THREAD,
        projectId: ProjectId.make("project:whole-plan"),
        title: "Thread",
        modelSelection,
        runtimeMode: "full-access",
        interactionMode: "plan",
        branch: null,
        worktreePath: cwd,
        createdBy: "user",
        creationSource: "web",
      });
      for (const [name, end] of [
        ["a", "completed"],
        ["b", "completed"],
        ["c", "interrupted"],
      ] as const) {
        const turn = yield* say(turns, `Plan ${name}`);
        yield* writePlan(turn, name, end);
        yield* endTurn(turn, end);
      }
      assert.deepEqual(yield* plans, ["a superseded", "b active", "c draft"]);

      const version = { id: "b", number: 2, status: "active", turn: null, markdown } as const;
      const part = { steps: [{ id: "2", title: "Door" }], done: [], isLast: false };
      const { text } = buildOrder(
        { ...version, built: [] },
        { knowsTheTalk: true, note: "", part },
      );
      yield* endTurn(yield* say(turns, text), "interrupted");
      assert.equal((yield* plans)[1], "b active");
      yield* endTurn(yield* say(turns, text), "completed");
      yield* endTurn(yield* say(turns, "Thank you"), "completed");
      assert.deepEqual(yield* plans, ["a superseded", "b active 2", "c draft"]);
    }).pipe(Effect.provide(layer));
  }),
);
