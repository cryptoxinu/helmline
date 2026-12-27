// How often a turn that the network cut off goes on by itself.
const MINUTE_MS = 60 * 1000;

/**
 * The waits before each new try. They grow so that an outage of about four hours is covered without
 * watching the network; after the last one the thread stays failed and the parent hears it.
 */
export const WAITS_MS: ReadonlyArray<number> = [1, 5, 15, 60, 180].map(
  (minutes) => minutes * MINUTE_MS,
);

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
