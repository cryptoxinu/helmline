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
import { userFacingDispatchErrorMessage } from "../../../orchestration-v2/UserFacingErrors.ts";

const THREAD = ThreadId.make("thread:whole-plan");
const driver = ProviderDriverKind.make("claudeAgent");
const modelSelection = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "one" };
const OUT_OF_DATE =
  "This plan is out of date: it was built already, or a newer one took its place.";
const MAY_CHANGE =
  "This plan may still change: a message to its thread is at work or waits. Build when it is done.";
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
const say = Effect.fnUntraced(function* (
  turns: ReadonlyArray<Started>,
  text: string,
  planId: string | null = null,
) {
  const count = turns.length;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "message.dispatch",
    commandId: CommandId.make(`say ${count} ${planId} ${text}`),
    threadId: THREAD,
    messageId: MessageId.make(`message:${count}`),
    text,
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    ...(planId === null
      ? {}
      : {
          sourcePlanRef: {
            threadId: THREAD,
            planId: PlanId.make(planId),
            runtimeMode: "full-access",
          },
        }),
    createdBy: "user",
    creationSource: "web",
  });
  yield* drain;
  yield* waitFor(({ providerTurns }) => providerTurns.some(({ status }) => status === "running"));
  return turns[count]!;
});

type End = "completed" | "interrupted";

/** The agent writes a plan, whole or cut off. It says nothing of the ones before, as Codex does not. */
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
      status: end === "completed" ? "active" : "draft",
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

const plans = Effect.map(read, (thread) =>
  thread.plans.flatMap((plan) =>
    plan.kind === "proposed_plan" ? [`${plan.id} ${plan.status}`] : [],
  ),
);

const settings = Effect.map(
  read,
  ({ thread }) => `${thread.interactionMode} ${thread.runtimeMode}`,
);

/** A thread that plans, with an agent that answers by hand. */
const makeApp = Effect.fnUntraced(function* (supportsRuntimeModeSwitchInSession: boolean) {
  const cwd = yield* checkpointWorkspace("whole-plan");
  const turns: Array<Started> = [];
  const { sessions } = ClaudeProviderCapabilities;
  const layer = McpToolkitSupport.makeMcpTestBaseLayer({
    prefix: "whole-plan-",
    name: "whole-plan",
    adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([
      McpToolkitSupport.makeScriptedProviderAdapter({
        ...modelSelection,
        driver,
        cwd,
        capabilities: {
          ...ClaudeProviderCapabilities,
          sessions: { ...sessions, supportsRuntimeModeSwitchInSession },
        },
        turns,
      }),
    ]),
    settings: { providerInstances: { [modelSelection.instanceId]: { driver, enabled: true } } },
  });
  const begin = Orchestrator.OrchestratorV2.use((orchestrator) =>
    orchestrator.dispatch({
      type: "thread.create",
      commandId: CommandId.make("create"),
      threadId: THREAD,
      projectId: ProjectId.make("project:whole-plan"),
      title: "Thread",
      modelSelection,
      runtimeMode: "approval-required",
      interactionMode: "plan",
      branch: null,
      worktreePath: cwd,
      createdBy: "user",
      creationSource: "web",
    }),
  );
  return { turns, layer, begin };
});

// Some agents take a new access level only with a new session.
it.effect.each([true, false])(
  "builds the newest plan with everything or nothing (%s)",
  (canSwitch) =>
    Effect.gen(function* () {
      const { turns, layer, begin } = yield* makeApp(canSwitch);
      yield* Effect.gen(function* () {
        yield* begin;
        for (const [name, end] of [
          ["a", "completed"],
          ["b", "completed"],
          ["c", "interrupted"],
        ] as const) {
          const turn = yield* say(turns, `Plan ${name}`);
          yield* writePlan(turn, name, end);
          yield* endTurn(turn, end);
        }
        assert.deepEqual(yield* plans, ["a active", "b active", "c draft"]);
        // A phone that has not heard of the newer plan yet still offers the one before.
        const refused = yield* Effect.flip(say(turns, buildOrder(markdown, ""), "a"));
        assert.equal(userFacingDispatchErrorMessage(refused), OUT_OF_DATE);
        assert.deepEqual(yield* plans, ["a active", "b active", "c draft"]);
        assert.equal(yield* settings, "plan approval-required");
        const building = yield* say(turns, buildOrder(markdown, ""), "b");
        const { interactionMode, runtimeMode } = building.turn.runtimePolicy;
        assert.equal(`${interactionMode} ${runtimeMode}`, "default full-access");
        assert.equal(yield* settings, "default full-access");
        yield* endTurn(building, "completed");
        assert.deepEqual(yield* plans, ["a superseded", "b completed", "c draft"]);
        const again = yield* Effect.flip(say(turns, buildOrder(markdown, ""), "b"));
        assert.equal(userFacingDispatchErrorMessage(again), OUT_OF_DATE);
      }).pipe(Effect.provide(layer));
    }),
);

it.effect("does not build a plan while a message that may change it is at work or waits", () =>
  Effect.gen(function* () {
    const { turns, layer, begin } = yield* makeApp(true);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* begin;
      const planning = yield* say(turns, "Plan a");
      yield* writePlan(planning, "a", "completed");
      yield* endTurn(planning, "completed");
      const revising = yield* say(turns, "Make it wider");
      // The phone still shows the plan from before the change.
      const refuse = Effect.fnUntraced(function* (tap: string) {
        const refused = yield* Effect.flip(say(turns, tap, "a"));
        assert.equal(userFacingDispatchErrorMessage(refused), MAY_CHANGE);
        assert.deepEqual(yield* plans, ["a active"]);
        assert.equal(yield* settings, "plan approval-required");
      });
      yield* refuse("while it is at work");
      yield* orchestrator.dispatch({
        type: "message.dispatch",
        commandId: CommandId.make("wait"),
        threadId: THREAD,
        messageId: MessageId.make("message:wait"),
        text: "And higher",
        attachments: [],
        dispatchMode: { type: "queue_after_active" },
        createdBy: "user",
        creationSource: "web",
      });
      yield* orchestrator.dispatch({
        type: "run.interrupt",
        commandId: CommandId.make("stop"),
        threadId: THREAD,
        runId: revising.turn.runId,
        holdQueue: true,
      });
      yield* endTurn(revising, "interrupted");
      const { runs } = yield* read;
      assert.deepEqual(
        runs.map(({ status }) => status),
        ["completed", "interrupted", "queued"],
      );
      yield* refuse("while one waits");
      yield* orchestrator.dispatch({
        type: "queued-run.cancel",
        commandId: CommandId.make("cancel"),
        threadId: THREAD,
        runId: runs[2]!.id,
      });
      const building = yield* say(turns, buildOrder(markdown, ""), "a");
      assert.equal(building.turn.runtimePolicy.interactionMode, "default");
    }).pipe(Effect.provide(layer));
  }),
);
