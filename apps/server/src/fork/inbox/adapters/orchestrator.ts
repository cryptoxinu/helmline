// The inbox on upstream's thread store, queue and scheduler.
import { CommandId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type {
  OrchestrationV2ConversationMessage,
  OrchestrationV2DomainEvent,
  OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import { modelSelectionsEqual } from "@t3tools/shared/model";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import { isSlashCommandMessage } from "../../../orchestration-v2/ContextHandoffDelivery.ts";
import * as ProjectionStore from "../../../orchestration-v2/ProjectionStore.ts";
import { queuedRunsInDeliveryOrder } from "../../../orchestration-v2/QueuedRunOrder.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import type { WaitingMessage } from "../contract.ts";
import { type BusyThread, InboxError, type InboxPort } from "../port.ts";

/** A run that is more than its message: the turn would take the words and lose the rest. */
export const isMoreThanWords = (run: Partial<OrchestrationV2Run>) =>
  run.outputSchema !== undefined ||
  run.freshContext === true ||
  run.sourcePlanRef !== undefined ||
  run.workspacePreparation !== undefined ||
  run.delegatedTaskId !== undefined ||
  (run.restartContinuationOfRunId ??
    run.manualContinuationOfRunId ??
    run.usageLimitContinuationOfRunId) !== undefined;

const senderOf = (message: OrchestrationV2ConversationMessage) =>
  message.scheduledTaskId ??
  message.linkedSender?.threadId ??
  message.senderThreadId ??
  message.createdBy;

interface Models {
  /** What the running turn was started with. */
  readonly turn: ModelSelection;
  /** What the thread is set to now, for a message that names no model. */
  readonly thread: ModelSelection;
}

/** A waiting message in our words, or nothing for reports, which upstream delivers by itself. */
export function toWaiting(
  run: OrchestrationV2Run,
  message: OrchestrationV2ConversationMessage | undefined,
  models: Models,
): ReadonlyArray<WaitingMessage> {
  if (message === undefined || run.steerWhenReadyRunId !== undefined) return [];
  if (message.delegatedCompletion !== undefined || message.notification !== undefined) return [];
  const isFromPerson = message.createdBy === "user" && message.scheduledTaskId === undefined;
  return [
    {
      runId: run.id,
      sender: senderOf(message),
      isFromPerson,
      at: DateTime.toEpochMillis(run.requestedAt),
      canJoin:
        run.explicitQueue !== true &&
        (isFromPerson || message.createdBy === "agent") &&
        message.scheduledTaskId === undefined &&
        !isSlashCommandMessage(message) &&
        modelSelectionsEqual(
          message.followsThreadSelection === true ? models.thread : run.modelSelection,
          models.turn,
        ) &&
        !isMoreThanWords(run),
    },
  ];
}

const inOurWords = Effect.mapError((cause: unknown) => new InboxError({ cause }));

/** Threads that may have a queue: those at work when the app started, and every new one since. */
const makeCandidates = Effect.fnUntraced(function* (
  threads: ThreadManagement.ThreadManagementService["Service"],
) {
  const candidates = new Set<ThreadId>();
  let isSeeded = false;
  const note = (event: OrchestrationV2DomainEvent) =>
    Effect.sync(() => {
      if (event.type !== "run.created" && event.type !== "run.updated") return;
      if (event.payload.status === "queued") candidates.add(event.threadId);
    });
  yield* Effect.suspend(() => {
    // What was missed while nobody listened is found as after a start.
    isSeeded = false;
    return Stream.runForEach(threads.streamDomainEvents, note);
  }).pipe(
    Effect.tapError((cause) => Effect.logWarning("the inbox listens again", { cause })),
    Effect.retry({ schedule: Schedule.spaced("1 minute"), times: 1_000 }),
    Effect.forkScoped,
  );
  const seed = Effect.gen(function* () {
    if (isSeeded) return;
    const completedAfter = DateTime.formatIso(yield* DateTime.now);
    const active = yield* threads.getAgentAwarenessSnapshot(undefined, { completedAfter });
    for (const { id } of active.threads) candidates.add(id);
    isSeeded = true;
  });
  return { candidates, seed };
});

const makePort = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const { candidates, seed } = yield* makeCandidates(threads);

  const read = Effect.fnUntraced(function* (threadId: ThreadId) {
    // Out before the reading, so that a message that arrives meanwhile puts it back in.
    candidates.delete(threadId);
    const { runs, thread } = yield* projections.getThreadRecords(threadId, ["runs"], {
      runStatuses: ["queued", "running"],
    });
    const queued = runs.filter(({ status }) => status === "queued");
    if (queued.length === 0) return [];
    candidates.add(threadId);
    const turn = runs.findLast(({ status }) => status === "running");
    // Held by the person: nothing leaves the queue until they let it go.
    if (turn === undefined || queued.some(({ queueHeld }) => queueHeld === true)) return [];
    const messages = yield* projections.getMessagesById(
      threadId,
      queued.map(({ userMessageId }) => userMessageId),
    );
    const inOrder = queuedRunsInDeliveryOrder({ runs, messages: [...messages.values()] });
    const models = { turn: turn.modelSelection, thread: thread.modelSelection };
    const busy: BusyThread = {
      threadId,
      turnSince: DateTime.toEpochMillis(turn.startedAt ?? turn.requestedAt),
      waiting: inOrder.flatMap((run) => toWaiting(run, messages.get(run.userMessageId), models)),
    };
    return [busy];
  });

  const readOrSkip = (threadId: ThreadId) =>
    read(threadId).pipe(
      // A deleted thread stays out.
      Effect.catchTags({ ProjectionStoreThreadNotFoundError: () => Effect.succeed([]) }),
      Effect.catch((cause) =>
        Effect.logWarning("cannot read a queue", { threadId, cause }).pipe(
          Effect.andThen(Effect.sync(() => void candidates.add(threadId))),
          Effect.as([]),
        ),
      ),
    );

  return {
    busyThreads: Effect.gen(function* () {
      yield* seed;
      return (yield* Effect.forEach([...candidates], readOrSkip)).flat();
    }).pipe(inOurWords),
    join: Effect.fnUntraced(function* (threadId: string, runId: string) {
      // A refused command stays refused under its id, so each attempt has its own.
      const at = DateTime.toEpochMillis(yield* DateTime.now);
      return yield* threads.steerQueuedRun({
        threadId: ThreadId.make(threadId),
        queuedRunId: RunId.make(runId),
        commandId: CommandId.make(`inbox:${runId}:${at}`),
      });
    }, inOurWords),
  } satisfies InboxPort;
});

/** @param start makes the look that the scheduler repeats every few seconds */
export const layer = <E>(start: (port: InboxPort) => () => Effect.Effect<void, E>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const scheduler = yield* Scheduler.Scheduler;
      const look = start(yield* makePort);
      yield* scheduler.register("inbox", look());
    }),
  );
