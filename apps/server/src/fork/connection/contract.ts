// How often a turn that the network cut off goes on by itself.
const MINUTE_MS = 60 * 1000;

/** The waits before each new try. After the last one the thread stays failed and the parent hears it. */
export const WAITS_MS: ReadonlyArray<number> = [1, 5, 15, 30].map((minutes) => minutes * MINUTE_MS);

/** While the network is gone, a try that is due within this time is put off by it, and not used up. */
export const PUT_OFF_MS = MINUTE_MS;
/** After this long we no longer trust our own answer that the network is gone. */
export const LONGEST_OUTAGE_MS = 24 * 60 * MINUTE_MS;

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
