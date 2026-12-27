// Upstream's threads as the plain facts that sorting and wording need.
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  resolveThreadRequest,
} from "@t3tools/client-runtime/state/thread-status";
import { isSubagentShellActive } from "@t3tools/client-runtime/state/thread-subagents";
import { INDEFINITE_SNOOZE_UNTIL } from "@t3tools/contracts/settings";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import * as DateTime from "effect/DateTime";

import type { AgentState, Ask, ThreadFacts } from "../threads.ts";

export type Thread = EnvironmentThreadShell;
type ChildShell = Thread["source"];

const LISTED_AS: Readonly<
  Record<ReturnType<typeof resolveThreadListRowStatus>, ThreadFacts["status"]>
> = {
  connecting: "offline",
  reconnecting: "offline",
  offline: "offline",
  approval: "working",
  input: "working",
  action: "working",
  request: "idle",
  preparing: "working",
  working: "working",
  waiting: "waiting",
  failed: "failed",
  limited: "limited",
  ready: "idle",
};

export const time = (value: string | null | undefined): number | null => {
  const at = Date.parse(value ?? "");
  return Number.isNaN(at) ? null : at;
};

/** "Indefinitely" is a date in the year 9999 to upstream, and no time at all to a person. */
const wakesAt = (until: string | null) =>
  until === INDEFINITE_SNOOZE_UNTIL ? Number.POSITIVE_INFINITY : time(until);

/** A plan that was never built stays open on the server, so only a thread that still plans has one for the person. */
export const hasPlanReady = (
  thread: Pick<Thread, "interactionMode" | "hasActionableProposedPlan">,
): boolean => thread.interactionMode === "plan" && thread.hasActionableProposedPlan;

export function askOf(thread: Thread): Ask | null {
  const request = resolveThreadRequest(thread);
  if (request === "action") return "finish";
  if (request === "input") return "question";
  if (request === "request") return "guest";
  if (request === null) return hasPlanReady(thread) ? "plan" : null;
  const kind = thread.source.pendingRuntimeRequest?.kind;
  if (kind === "command") return "command";
  return kind === "file-change" || kind === "file-read" ? "files" : "permission";
}

export const threadKey = (thread: Thread): string => `${thread.environmentId}:${thread.id}`;

export function factsOf(thread: Thread, project: string | null, now: string): ThreadFacts {
  return {
    key: threadKey(thread),
    title: thread.title,
    project,
    ask: askOf(thread),
    status: LISTED_AS[resolveThreadListRowStatus(thread)],
    settled: thread.settledOverride === "settled",
    snoozedUntil: effectiveSnoozed(thread, { now }) ? wakesAt(thread.snoozedUntil) : null,
    unseen: hasUnseenCompletion(thread),
    error: thread.runtime?.lastError ?? null,
    refillsAt: time(thread.runtime?.usageLimitResetAt),
    askedAt: thread.source.pendingRuntimeRequest
      ? DateTime.toEpochMillis(thread.source.pendingRuntimeRequest.createdAt)
      : null,
    startedAt: time(
      thread.runtime?.activityStartedAt ??
        thread.latestRun?.startedAt ??
        thread.latestRun?.requestedAt,
    ),
    finishedAt: time(thread.latestRun?.completedAt ?? thread.updatedAt),
  };
}

/**
 * An agent answers the questions of its own subagents, so those are the person's only once the
 * thread itself says so.
 */
function asksPerson({ pendingRuntimeRequest: request }: ChildShell, threadAsks: boolean): boolean {
  if (request === null || request.kind === "auth_refresh") return false;
  return request.kind !== "user_input" || request.userOnly === true || threadAsks;
}

function agentState(child: ChildShell, threadAsks: boolean): AgentState {
  if (asksPerson(child, threadAsks)) return "needsYou";
  if (isSubagentShellActive(child)) return "working";
  return child.status === "failed" ? "failed" : "done";
}

const ORDER: ReadonlyArray<AgentState> = ["needsYou", "failed", "working", "done"];

/** The subagents of the turn the thread is on: those at work, and those started since it began. */
export function agentStates(
  children: ReadonlyArray<ChildShell>,
  turn: {
    readonly startedAt: number | null;
    /** Subagents at work, as the thread counts them. */
    readonly running: number;
    /** The thread passes a question of a subagent on to the person. */
    readonly asks: boolean;
  },
): ReadonlyArray<AgentState> {
  const current = children.filter((child) => {
    if (child.archivedAt !== null || child.deletedAt !== null) return false;
    if (child.pendingRuntimeRequest !== null || isSubagentShellActive(child)) return true;
    const asked = child.latestRunRequestedAt ?? child.createdAt;
    return turn.startedAt !== null && DateTime.toEpochMillis(asked) >= turn.startedAt;
  });
  const states = current.map((child) => agentState(child, turn.asks));
  // One that asks is still at work, and the thread counts it as well.
  const known = current.filter(isSubagentShellActive).length;
  // Some agents start helpers that have no thread of their own; the thread only counts them.
  for (let missing = turn.running - known; missing > 0; missing -= 1) states.push("working");
  return states.sort((left, right) => ORDER.indexOf(left) - ORDER.indexOf(right));
}
