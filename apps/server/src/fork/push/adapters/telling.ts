// What upstream's threads have to say to a person who is away: once as messages, once as a card.
import { type EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { CardPhase, CardThread } from "@t3tools/fork-core/card";
import {
  type AgentAwarenessPhase,
  projectThreadAwarenessV2,
  subagentUserWait,
} from "@t3tools/shared/agentAwareness";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as EffectOutbox from "../../../orchestration-v2/EffectOutbox.ts";
import type { AgentAwarenessThread } from "../../../orchestration-v2/ProjectionStore.ts";
import type { Kind, Moment, ThreadMoment } from "../contract.ts";

/** A thread as the store tells it, and whether its last turn left a plan for the person. */
export type Telling = AgentAwarenessThread & { readonly hasPlanReady: boolean };

const KINDS: Readonly<Partial<Record<AgentAwarenessPhase, Kind>>> = {
  waiting_for_approval: "permission",
  waiting_for_input: "question",
  completed: "finished",
  failed: "failed",
};

const PHASES: Readonly<Partial<Record<AgentAwarenessPhase, CardPhase>>> = {
  starting: "running",
  running: "running",
  waiting_for_approval: "waiting_for_approval",
  waiting_for_input: "waiting_for_input",
  completed: "completed",
  failed: "failed",
};

/** The thread that speaks for this one, or null when it speaks for itself. */
export const speaksThrough = ({ lineage }: AgentAwarenessThread): ThreadId | null =>
  lineage.relationshipToParent === "subagent" || lineage.sideChat === true
    ? lineage.parentThreadId
    : null;

/** When it began to wait for the person, in epoch milliseconds. */
function askedAt({ pendingRuntimeRequest, pendingBackgroundTasks }: AgentAwarenessThread) {
  const marks = (pendingBackgroundTasks ?? []).flatMap(({ needsUserAction, needsUserActionAt }) =>
    needsUserAction === true && needsUserActionAt !== undefined
      ? [Date.parse(needsUserActionAt)]
      : [],
  );
  const asked =
    pendingRuntimeRequest === null
      ? marks
      : [...marks, DateTime.toEpochMillis(pendingRuntimeRequest.createdAt)];
  return asked.length === 0 ? null : Math.max(...asked);
}

const endedAt = ({ latestRunCompletedAt }: AgentAwarenessThread) =>
  latestRunCompletedAt == null ? null : DateTime.toEpochMillis(latestRunCompletedAt);

/** The same as Home: only a permission, a new question or a new failure ends "Later" early. */
function isQuiet(thread: AgentAwarenessThread, phase: AgentAwarenessPhase, now: DateTime.Utc) {
  const { archivedAt, snoozedAt, snoozedUntil } = thread;
  if (archivedAt !== null) return true;
  if (snoozedUntil == null || !DateTime.isGreaterThan(snoozedUntil, now)) return false;
  if (phase === "waiting_for_approval") return false;
  if (phase !== "waiting_for_input" && phase !== "failed") return true;
  const since = phase === "failed" ? endedAt(thread) : askedAt(thread);
  return since !== null && snoozedAt != null && since <= DateTime.toEpochMillis(snoozedAt);
}

/** Its account ran out: no error, and it goes on when that refills. */
const isAtLimit = (thread: AgentAwarenessThread, phase: AgentAwarenessPhase) =>
  phase === "failed" && thread.lastErrorClass === "usage_limit";

interface ChildWait {
  readonly child: AgentAwarenessThread;
  readonly id: string;
  readonly waitsForInput: boolean;
}

/** What subagents at any depth wait for, by the thread that a person sees. */
function waitsBySpeaker(threads: ReadonlyArray<AgentAwarenessThread>) {
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const waits = new Map<ThreadId, ReadonlyArray<ChildWait>>();
  for (const child of threads) {
    const wait = child.archivedAt === null ? subagentUserWait(child) : null;
    if (wait === null) continue;
    const seen = new Set<ThreadId>();
    let above: AgentAwarenessThread | undefined = child;
    for (let id = speaksThrough(child); id !== null && !seen.has(id);) {
      seen.add(id);
      above = byId.get(id);
      id = above === undefined ? null : speaksThrough(above);
    }
    if (above === undefined || above === child) continue;
    waits.set(above.id, [...(waits.get(above.id) ?? []), { child, ...wait }]);
  }
  return waits;
}

const NO_WAITS: ReadonlyArray<ChildWait> = [];

const stateOf = (thread: AgentAwarenessThread, environmentId: EnvironmentId) =>
  projectThreadAwarenessV2({ environmentId, project: { title: "" }, thread })?.phase;

/** What a thread says for itself, or nothing. */
function ownMoment(thread: Telling, isHeldUp: boolean, now: DateTime.Utc): ThreadMoment | null {
  const { id: threadId, title } = thread;
  const phase = stateOf(thread, "" as never);
  const said = phase === undefined ? undefined : KINDS[phase];
  if (phase === undefined || said === undefined || isQuiet(thread, phase, now)) return null;
  const isResult = said === "finished" || said === "failed";
  if (isResult && isHeldUp) return null;
  const run = thread.latestRunId ?? "";
  const about =
    thread.pendingRuntimeRequest?.id ?? (isResult ? run : `${run} ${askedAt(thread) ?? ""}`);
  const isPlan = said === "finished" && thread.hasPlanReady;
  const kind = isAtLimit(thread, phase) ? "limited" : isPlan ? "plan" : said;
  // One name for both, so that a plan that is built or replaced later does not ring again as finished.
  return { id: `${threadId} ${said} ${about}`, kind, threadId, title };
}

/** What a thread has to say, or nothing. A subagent speaks through the thread the person sees. */
export function toMoments(
  threads: ReadonlyArray<Telling>,
  now: DateTime.Utc,
): ReadonlyArray<ThreadMoment> {
  const waits = waitsBySpeaker(threads);
  return threads.flatMap((thread): ReadonlyArray<ThreadMoment> => {
    if (thread.archivedAt !== null) return [];
    const { id: threadId, title } = thread;
    const asked = (waits.get(threadId) ?? NO_WAITS).map(
      ({ child, id, waitsForInput }): ThreadMoment => ({
        id: `${child.id} ${id}`,
        kind: waitsForInput ? "question" : "permission",
        threadId,
        title,
      }),
    );
    // It is not over while one of its subagents still asks.
    const own = ownMoment(thread, asked.length > 0, now);
    return own === null ? asked : [...asked, own];
  });
}

/** This Mac's threads as rows of the card. Apple passes them on, so the project stays out. */
export function toCardThreads(
  threads: ReadonlyArray<Telling>,
  environmentId: EnvironmentId,
  now: DateTime.Utc,
): ReadonlyArray<CardThread> {
  const waits = waitsBySpeaker(threads);
  return threads.flatMap((thread): ReadonlyArray<CardThread> => {
    if (thread.archivedAt !== null) return [];
    const { id: threadId, title } = thread;
    const row = (phase: CardPhase, at: number | null): ReadonlyArray<CardThread> => [
      { environmentId, threadId, title, project: null, phase, at: at ?? 0 },
    ];
    const own = stateOf(thread, environmentId);
    const isAsking = own === "waiting_for_approval" || own === "waiting_for_input";
    const wait = waits.get(threadId)?.[0];
    if (wait !== undefined && !isAsking)
      return row(
        wait.waitsForInput ? "waiting_for_input" : "waiting_for_approval",
        askedAt(wait.child),
      );
    const phase = own === undefined ? undefined : PHASES[own];
    if (own === undefined || phase === undefined || isQuiet(thread, own, now)) return [];
    // The card has no word for waiting, and "Failed" is not true.
    if (isAtLimit(thread, own)) return [];
    // Its other times move with every step, and each new card is a message to the phone.
    if (phase === "running") return row(phase, 0);
    if (isAsking) return row(phase, askedAt(thread));
    const isPlan = phase === "completed" && thread.hasPlanReady;
    return row(
      isPlan ? "waiting_for_approval" : phase,
      endedAt(thread) ?? DateTime.toEpochMillis(thread.updatedAt),
    );
  });
}

/** Leaves out the failures of turns that go on by themselves; the last one, with no try left, is told. */
export const makeWithoutRetried = Effect.map(
  EffectOutbox.EffectOutboxV2,
  (outbox) => (moments: ReadonlyArray<Moment>) =>
    Effect.filter(moments, (moment) =>
      moment.kind === "failed"
        ? outbox.hasPendingRestartContinuation(ThreadId.make(moment.threadId)).pipe(
            Effect.map((isRetried) => !isRetried),
            // A message too many is better than a failure that nobody hears of.
            Effect.orElseSucceed(() => true),
          )
        : Effect.succeed(true),
    ),
);

/** Where upstream keeps those next tries. */
export const layerRetries = EffectOutbox.layer;
