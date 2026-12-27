// Upstream's threads as the plain facts that sorting and wording need.
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  resolveThreadListRowStatus,
  resolveThreadRequest,
} from "@t3tools/client-runtime/state/thread-status";
import { INDEFINITE_SNOOZE_UNTIL, type ServerSettings } from "@t3tools/contracts/settings";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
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

/**
 * When a turn that was cut off goes on by itself, or null when it does not. The Mac says so in the
 * field that upstream has for a usage limit's reset, and a Stop takes it back there.
 */
export function goesOnAt(thread: Thread, now: number): number | null {
  const { limitRecovery: recovery, runtime, latestRun } = thread;
  if (
    recovery?.autoResume !== true ||
    recovery.runId !== latestRun?.runId ||
    runtime?.status !== "failed" ||
    runtime.lastErrorClass === "usage_limit" ||
    thread.settledOverride === "settled" ||
    thread.archivedAt !== null
  )
    return null;
  const at = time(recovery.resetAt);
  return at !== null && at > now ? at : null;
}

/** The same for a client that knows the Mac's settings: once the person switched it off, nothing goes on. */
export function mayGoOnAt(
  thread: Thread,
  settings: ServerSettings | undefined,
  now: number,
): number | null {
  const isOff =
    settings !== undefined &&
    !resolveProjectSettings(settings, thread.projectId).settings.continueThreadsAfterServerUpdate;
  return isOff ? null : goesOnAt(thread, now);
}

export function factsOf(thread: Thread, project: string | null, now: string): ThreadFacts {
  return {
    key: threadKey(thread),
    title: thread.title,
    project,
    ask: askOf(thread),
    status:
      goesOnAt(thread, Date.parse(now)) === null
        ? LISTED_AS[resolveThreadListRowStatus(thread)]
        : "waiting",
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
