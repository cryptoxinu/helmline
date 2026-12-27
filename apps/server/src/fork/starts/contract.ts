// How long a turn may show "Starting", and what the thread says when it takes longer.
const MINUTE_MS = 60 * 1000;

/** A helper waits this long for an account that is out of allowance; then the provider itself answers. */
export const LIMITED_WAIT_MS = MINUTE_MS;
/** The longest wait for a turn among other helpers of the same account. */
export const LONGEST_WAIT_MS = 5 * MINUTE_MS;
/** A start with work behind it, such as opening a long conversation or restoring a worktree. */
export const LONGEST_START_MS = 20 * MINUTE_MS;
/** A start that nothing works on any more. */
export const LOST_START_MS = 2 * MINUTE_MS;

export interface Start {
  readonly threadId: string;
  readonly runId: string;
  readonly attemptId: string;
  readonly rootNodeId: string;
  /** Something will still start it, or is doing so. */
  readonly hasWork: boolean;
  /** An earlier step of the thread that has not finished and that the start waits for. */
  readonly behind: string | null;
}

/** @returns what the thread and a waiting parent read, or null while the start may go on */
export function whyToEnd({ hasWork, behind }: Start, waitedMs: number): string | null {
  if (!hasWork)
    return waitedMs < LOST_START_MS
      ? null
      : "Helmline lost this turn before it started, so the agent never got the message. Send it again.";
  if (waitedMs < LONGEST_START_MS) return null;
  const minutes = LONGEST_START_MS / MINUTE_MS;
  return behind === null
    ? `This turn did not start within ${minutes} minutes, so Helmline ended it. The agent never got the message. Send it again.`
    : `This turn waited ${minutes} minutes for an earlier step of this thread (${behind}), so Helmline ended it. The agent never got the message. Send it again; if that does not help, restart Helmline.`;
}
