import type {
  OrchestrationV2Run,
  OrchestrationV2Subagent,
} from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";

type Run = Pick<
  OrchestrationV2Run,
  "id" | "ordinal" | "status" | "completedAt" | "providerThreadId"
>;
type Child = Pick<
  OrchestrationV2Subagent,
  "origin" | "runId" | "title" | "prompt" | "completedAt" | "childThreadId"
>;

/** How upstream records a child whose session closed under it. */
export const STOPPED = ["interrupted"] as const satisfies ReadonlyArray<
  OrchestrationV2Subagent["status"]
>;

const MOST_NAMED = 10;
const LONGEST_NAME = 160;

function nameOf({ title, prompt, childThreadId }: Child): string {
  const name = (title?.trim() || prompt.trim() || "unnamed").replaceAll(/\s+/g, " ");
  const short = name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME)}…` : name;
  return `- ${short}${childThreadId === null ? "" : ` (thread ${childThreadId})`}`;
}

/**
 * For a model that comes back: its own children that were stopped after its last finished turn. What it is
 * handed covers only what the other model did, so it would still wait for them.
 */
export function stoppedChildrenNote(
  run: Run,
  runs: ReadonlyArray<Run>,
  stopped: ReadonlyArray<Child>,
): string {
  const own = runs.filter(
    (other) =>
      other.providerThreadId === run.providerThreadId &&
      other.ordinal < run.ordinal &&
      other.status !== "rolled_back",
  );
  const heard = own
    .toSorted((a, b) => a.ordinal - b.ordinal)
    .findLast(({ status }) => status === "completed")?.completedAt;
  const lost = stopped.filter(
    ({ origin, runId, completedAt }) =>
      origin === "provider_native" &&
      own.some(({ id }) => id === runId) &&
      completedAt !== null &&
      (heard == null || DateTime.isGreaterThanOrEqualTo(completedAt, heard)),
  );
  if (lost.length === 0) return "";
  return [
    "Note: these subagents of yours were stopped before they finished and will not report back. Read what one had done with t3_thread_read, and start again only what is still needed:",
    ...lost.slice(0, MOST_NAMED).map(nameOf),
    ...(lost.length > MOST_NAMED ? [`- and ${lost.length - MOST_NAMED} more`] : []),
  ].join("\n");
}
