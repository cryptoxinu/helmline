// Which failed turns were cut off by the network, and how often they go on by themselves.
const MINUTE_MS = 60 * 1000;

/** The waits before each new try. After the last one the thread stays failed and the parent hears it. */
export const WAITS_MS: ReadonlyArray<number> = [1, 5, 15, 30].map((minutes) => minutes * MINUTE_MS);

/** While the network is gone, a try that is due within this time is put off by it, and not used up. */
export const PUT_OFF_MS = MINUTE_MS;
/** After this long we no longer trust our own answer that the network is gone. */
export const LONGEST_OUTAGE_MS = 24 * 60 * MINUTE_MS;

/** Upstream's wording for a Claude that never came up; our rule makes upstream write it from here. */
export const CLAUDE_NEVER_CAME_UP = "Claude timed out while starting up";

export interface Failure {
  readonly class: string;
  readonly code?: string | null | undefined;
  readonly message: string;
}

/** The agent's program ended by itself, or the provider refused the account: no network trouble. */
const OTHER_CODES = new Set([
  "process_killed_by_signal",
  "process_exited_nonzero",
  "process_exited",
  "api_error_429",
]);

/** How Claude Code words a request that got no answer at all. */
const NO_ANSWER =
  /\b(?:connect|connection|network|socket|timed out|fetch failed|ECONN[A-Z]+|ENOTFOUND|EAI_AGAIN|ETIMEDOUT)\b/iu;

export function isLostConnection(failure: Failure | null | undefined): boolean {
  if (failure == null || OTHER_CODES.has(failure.code ?? "")) return false;
  if (failure.class === "transport_error") return true;
  if (failure.message.startsWith(CLAUDE_NEVER_CAME_UP)) return true;
  // Claude gives a status whenever the API answered, and then the code carries it.
  return (
    failure.class === "provider_error" &&
    failure.code === "api_error" &&
    NO_ANSWER.test(failure.message)
  );
}

export interface Turn {
  readonly id: string;
  readonly status: string;
  readonly restartContinuationOfRunId?: string | undefined;
}

/** @returns how long to wait before this turn goes on, or undefined when it had all its tries */
export function waitBeforeNext(turn: Turn, turns: ReadonlyArray<Turn>): number | undefined {
  const byId = new Map(turns.map((one) => [one.id, one]));
  let failed = 0;
  for (
    let current: Turn | undefined = turn;
    current?.status === "failed" && failed <= WAITS_MS.length;
    current = byId.get(current.restartContinuationOfRunId ?? "")
  )
    failed += 1;
  return WAITS_MS[failed - 1];
}
