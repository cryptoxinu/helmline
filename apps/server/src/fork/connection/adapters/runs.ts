// The question upstream's continuation asks, on upstream's runs and error items.
import type { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  isDeliveredProviderTurn,
  type OrchestrationV2Run,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import type { ServerSettings } from "@t3tools/contracts/settings";
import { latestRootProviderFailure, runRanAfter } from "@t3tools/shared/orchestrationV2ThreadError";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as EffectOutbox from "../../../orchestration-v2/EffectOutbox.ts";
import { cancelledBeforeStart } from "../../../orchestration-v2/RestartBackgroundNote.ts";
import { waitBeforeNext } from "../contract.ts";
import { isLostConnection } from "./failure.ts";

type Thread = Pick<
  OrchestrationV2ThreadProjection,
  "thread" | "runs" | "providerTurns" | "turnItems"
>;

/** A helper's result that never reached its parent; upstream sends that one again itself. */
const isUnreadResult = (run: OrchestrationV2Run, runs: ReadonlyArray<OrchestrationV2Run>) =>
  runs.some((parent) => parent.delegatedCompletion?.delivery?.messageId === run.userMessageId);

/** Whether the network cut this turn off, so that it may go on where it stopped. */
export const lostConnection = (
  run: OrchestrationV2Run,
  turnItems: Parameters<typeof latestRootProviderFailure>[1],
): boolean => isLostConnection(latestRootProviderFailure(run, turnItems));

/** Whether another turn has started since; then this one is history, whatever ended it. */
const isReplaced = (run: OrchestrationV2Run, { runs }: Thread): boolean =>
  runs.some(
    (other) =>
      other.id !== run.id &&
      other.status !== "queued" &&
      !cancelledBeforeStart(other) &&
      runRanAfter(other, run),
  );

/** Whether this thread's turns go on by themselves, as the person set it. */
const mayContinue = (settings: ServerSettings, { projectId }: Thread["thread"]): boolean =>
  resolveProjectSettings(settings, projectId).settings.continueThreadsAfterServerUpdate;

/**
 * @param upstreams how long upstream waits with a turn of its own that did not start
 * @returns the wait before the turn goes on, or undefined when it does not
 */
export function waitToContinue(
  run: OrchestrationV2Run,
  thread: Thread,
  settings: ServerSettings,
  upstreams: (run: OrchestrationV2Run, thread: Thread) => number | undefined,
): number | undefined {
  if (isReplaced(run, thread) || !mayContinue(settings, thread.thread)) return undefined;
  if (!lostConnection(run, thread.turnItems)) return upstreams(run, thread);
  const reachedAgent = thread.providerTurns.some(
    (turn) => turn.runAttemptId === run.activeAttemptId && isDeliveredProviderTurn(turn),
  );
  return !reachedAgent && isUnreadResult(run, thread.runs)
    ? undefined
    : waitBeforeNext(run, thread.runs);
}

/**
 * What the thread says while it waits. It is upstream's own word for "goes on by itself at", which
 * a Stop already takes back; upstream acts on it only after a usage limit.
 */
export const goesOn = (
  thread: Thread["thread"],
  runId: RunId,
  now: DateTime.Utc,
  delayMs: number,
) => {
  const resetAt = DateTime.formatIso(DateTime.add(now, { milliseconds: delayMs }));
  return {
    type: "thread.metadata-updated" as const,
    threadId: thread.id,
    occurredAt: now,
    payload: { ...thread, limitRecovery: { runId, resetAt, autoResume: true } },
  };
};

/**
 * Whether a turn that ended still has a try. The failure and the try are written apart, and who asks
 * in between would take the failure for the end; so then the try is written here.
 */
export const hasTry = Effect.fnUntraced(function* <E>(input: {
  readonly isPending: Effect.Effect<boolean, E>;
  readonly written: Effect.Effect<Option.Option<unknown>, E>;
  readonly write: Effect.Effect<boolean, E>;
}) {
  if (!(yield* input.isPending)) return false;
  return Option.isSome(yield* input.written) || (yield* input.write);
});

/** Ends the try that a stopped turn still had, so that nothing waits until it is due. */
export const stopTry = Effect.fn("connection.stopTry")(
  function* (outbox: EffectOutbox.EffectOutboxV2Shape, threadId: ThreadId, runId: RunId) {
    const waiting = yield* outbox.get(`effect:restart-continuation:${runId}`);
    if (!Option.exists(waiting, ({ status }) => status === "pending")) return;
    const ended = yield* outbox.cancelUnsettled({
      threadId,
      effectTypes: ["provider-runtime.continue"],
      reason: "The turn was stopped.",
    });
    yield* outbox.signalCancellations(ended);
  },
  (effect, _outbox, threadId, runId) =>
    Effect.catchCause(effect, (cause) =>
      Effect.logWarning("Failed to end the try of a stopped turn", { threadId, runId, cause }),
    ),
);
