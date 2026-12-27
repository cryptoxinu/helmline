import { isOrchestrationV2WorkActive } from "@t3tools/contracts/orchestrationV2";
import type {
  OrchestrationV2Run,
  OrchestrationV2Subagent,
} from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";

type Run = Pick<
  OrchestrationV2Run,
  "id" | "ordinal" | "status" | "startedAt" | "completedAt" | "providerThreadId"
>;
type Child = Pick<
  OrchestrationV2Subagent,
  "origin" | "runId" | "status" | "title" | "prompt" | "completedAt" | "childThreadId"
>;

export const UNFINISHED = [
  "pending",
  "running",
  "waiting",
  "interrupted",
  "cancelled",
] as const satisfies ReadonlyArray<Child["status"]>;

const MOST_NAMED = 10;
const LONGEST_NAME = 160;

/** From when a child's end is news to this session: after its last finished turn, or else since the turn before the switch. */
function newsSince(run: Run, runs: ReadonlyArray<Run>): DateTime.Utc | null {
  const earlier = runs
    .filter((other) => other.ordinal < run.ordinal && other.startedAt !== null)
    .filter((other) => other.status !== "rolled_back")
    .toSorted((a, b) => a.ordinal - b.ordinal);
  const here = (other: Run) => other.providerThreadId === run.providerThreadId;
  const last =
    earlier.findLast((other) => here(other) && other.status === "completed") ??
    earlier.findLast((other) => !here(other));
  if (last === undefined) return null;
  return last.status === "completed" ? last.completedAt : last.startedAt;
}

function nameOf({ title, prompt, childThreadId }: Child): string {
  const name = (title?.trim() || prompt.trim() || "unnamed").replaceAll(/\s+/g, " ");
  const short = name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME)}…` : name;
  return `- subagent: ${short}${childThreadId === null ? "" : ` (thread ${childThreadId})`}`;
}

/**
 * An agent's own children end with its session, and the handed-over history does not mention them.
 * Upstream reports them after a restart or a crash; this does so when another model takes over.
 */
export function lostChildrenNote(
  run: Run,
  runs: ReadonlyArray<Run>,
  children: ReadonlyArray<Child>,
): string {
  const since = newsSince(run, runs);
  if (since === null) return "";
  const lost = children.filter((child) => {
    if (child.origin !== "provider_native") return false;
    const owner = runs.find(({ id }) => id === child.runId);
    if (owner === undefined || owner.status === "rolled_back") return false;
    // The old session may still be closing. A child of this session can be alive.
    if (isOrchestrationV2WorkActive(child.status))
      return owner.providerThreadId !== run.providerThreadId;
    return child.completedAt !== null && DateTime.isGreaterThanOrEqualTo(child.completedAt, since);
  });
  if (lost.length === 0) return "";
  return [
    "Note: these subagents did not finish. The session that ran them ended, so they will not report back. Read what one had done with t3_thread_read, and start again only what is still needed:",
    ...lost.slice(0, MOST_NAMED).map(nameOf),
    ...(lost.length > MOST_NAMED ? [`- and ${lost.length - MOST_NAMED} more`] : []),
  ].join("\n");
}
