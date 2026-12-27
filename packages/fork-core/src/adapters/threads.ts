// Upstream's threads as the plain facts that sorting and wording need.
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  resolveThreadListRowStatus,
  resolveThreadRequest,
} from "@t3tools/client-runtime/state/thread-status";
import { INDEFINITE_SNOOZE_UNTIL } from "@t3tools/contracts/settings";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import * as DateTime from "effect/DateTime";

import type { Ask, ThreadFacts } from "../threads.ts";

export type Thread = EnvironmentThreadShell;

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
