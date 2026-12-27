// A turn's failure and its next try are written apart. These tests hold the gap between the two
// open: what follows a failure does not run before the server is up, and here that is a switch.
import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EventId,
  MessageId,
  ProjectId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2Run } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import * as EffectOutbox from "../../../orchestration-v2/EffectOutbox.ts";
import * as EventSink from "../../../orchestration-v2/EventSink.ts";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import { ServerActivation } from "../../../serverActivation.ts";

const threadId = ThreadId.make("order");

const modelSelection = {
  instanceId: ProviderInstanceId.make("claudeAgent"),
  model: "claude-opus-5",
};
const adapter = McpToolkitSupport.makeScriptedProviderAdapter({
  ...modelSelection,
  driver: ProviderDriverKind.make("claudeAgent"),
  cwd: "/tmp/connection-order",
  capabilities: ClaudeProviderCapabilities,
  turns: [],
});

const inTheGap = <A, E>(
  test: (
    openGap: Effect.Effect<unknown>,
  ) => Effect.Effect<
    A,
    E,
    Orchestrator.OrchestratorV2 | EventSink.EventSinkV2 | EffectOutbox.EffectOutboxV2
  >,
) => {
  const gap = Deferred.makeUnsafe<void>();
  return test(Deferred.succeed(gap, undefined)).pipe(
    Effect.provide(
      McpToolkitSupport.makeMcpTestBaseLayer({
        prefix: "connection-order-",
        name: "connection-order",
        adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([adapter]),
      }).pipe(Layer.provide(Layer.succeed(ServerActivation, Deferred.await(gap)))),
    ),
  );
};

const send = Effect.fnUntraced(function* (text: string) {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "message.dispatch",
    createdBy: "user",
    creationSource: "web",
    commandId: CommandId.make(`send ${text}`),
    threadId,
    messageId: MessageId.make(text),
    text,
    attachments: [],
    dispatchMode: { type: "start_immediately" },
  });
  const { runs } = yield* orchestrator.getThreadProjection(threadId);
  return runs.at(-1)!;
});

const firstTurn = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  yield* orchestrator.dispatch({
    type: "thread.create",
    createdBy: "user",
    creationSource: "web",
    commandId: CommandId.make("create"),
    threadId,
    projectId: ProjectId.make("project"),
    title: "Order",
    modelSelection,
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: "/tmp/connection-order",
  });
  return yield* send("first");
});

const loseConnection = Effect.fnUntraced(function* (run: OrchestrationV2Run) {
  const events = yield* EventSink.EventSinkV2;
  const now = yield* DateTime.now;
  const id = `lost:${run.id}`;
  yield* events.commitCommand({
    commandId: CommandId.make(id),
    threadId,
    commandType: "provider-runtime.reconcile",
    acceptedAt: now,
    events: [
      {
        id: EventId.make(`${id}:error`),
        type: "turn-item.updated",
        threadId,
        runId: run.id,
        occurredAt: now,
        payload: {
          id: TurnItemId.make(id),
          type: "error",
          threadId,
          runId: run.id,
          nodeId: run.rootNodeId,
          providerThreadId: null,
          providerTurnId: null,
          nativeItemRef: null,
          parentItemId: null,
          ordinal: 5,
          status: "failed",
          title: null,
          startedAt: now,
          completedAt: now,
          updatedAt: now,
          failure: {
            class: "transport_error",
            message: "API Error: Unable to connect to API (ConnectionRefused)",
            code: "api_error",
            retryable: null,
          },
        },
      },
      {
        id: EventId.make(`${id}:run`),
        type: "run.updated",
        threadId,
        runId: run.id,
        occurredAt: now,
        payload: { ...run, status: "failed", completedAt: now },
      },
    ],
    effects: [],
  });
});

const tryOf = (run: OrchestrationV2Run) =>
  Effect.gen(function* () {
    const outbox = yield* EffectOutbox.EffectOutboxV2;
    return yield* outbox.get(`effect:restart-continuation:${run.id}`);
  });

/** Everything that follows from what was written has been done. */
const settled = Effect.forEach(Array.from({ length: 500 }), () => Effect.yieldNow, {
  discard: true,
});

it.effect("a turn that a newer one replaced before its try was written gets none", () =>
  inTheGap((openGap) =>
    Effect.gen(function* () {
      const first = yield* firstTurn;
      yield* loseConnection(first);
      yield* send("second");
      yield* openGap;
      yield* settled;
      assert.isTrue(Option.isNone(yield* tryOf(first)));
    }),
  ),
);

it.effect("a try that was written first is due as soon as a newer turn starts", () =>
  inTheGap((openGap) =>
    Effect.gen(function* () {
      const first = yield* firstTurn;
      yield* loseConnection(first);
      yield* openGap;
      yield* settled;
      const isDue = Effect.map(
        tryOf(first),
        Option.map(({ availableAt }) => Date.parse(availableAt)),
      );
      const now = DateTime.toEpochMillis(yield* DateTime.now);
      assert.deepEqual(yield* isDue, Option.some(now + 60_000));
      yield* send("second");
      assert.deepEqual(yield* isDue, Option.some(now));
    }),
  ),
);

it.effect("who waits for the turn hears of its try before it is written", () =>
  inTheGap((openGap) =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const first = yield* firstTurn;
      yield* loseConnection(first);
      const failed = (yield* orchestrator.getThreadProjection(threadId)).runs[0]!;
      assert.isTrue(yield* orchestrator.restartContinuationPending(failed));
      // And it can wait for it, as it is written now.
      assert.isTrue(Option.isSome(yield* tryOf(first)));
      yield* openGap;
      yield* settled;
      assert.isTrue(yield* orchestrator.restartContinuationPending(failed));
    }),
  ),
);

it.effect("a Stop between the failure and its try is kept", () =>
  inTheGap((openGap) =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const first = yield* firstTurn;
      yield* loseConnection(first);
      yield* orchestrator.dispatch({
        type: "thread.stop",
        commandId: CommandId.make("stop"),
        threadId,
      });
      yield* openGap;
      yield* settled;
      assert.isTrue(Option.isNone(yield* tryOf(first)));
    }),
  ),
);

it.effect("the thread says when it goes on, and a Stop takes that back", () =>
  inTheGap((openGap) =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const first = yield* firstTurn;
      yield* loseConnection(first);
      yield* openGap;
      yield* settled;
      const recovery = Effect.map(
        orchestrator.getThreadShell(threadId),
        (shell) => shell?.limitRecovery,
      );
      const resetAt = DateTime.formatIso(DateTime.add(yield* DateTime.now, { minutes: 1 }));
      assert.deepInclude(yield* recovery, { runId: first.id, resetAt, autoResume: true });
      yield* orchestrator.dispatch({
        type: "thread.stop",
        commandId: CommandId.make("stop"),
        threadId,
      });
      assert.deepInclude(yield* recovery, { runId: first.id, autoResume: false });
    }),
  ),
);
