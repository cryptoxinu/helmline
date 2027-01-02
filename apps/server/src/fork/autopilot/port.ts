// What autopilot needs from the app, in our words. `adapters/` answers with upstream's services.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { Account } from "@t3tools/fork-core/accountChoice";

/** What the person lets happen without being asked. */
export interface Preferences {
  readonly sameVendor: boolean;
  readonly otherVendors: boolean;
}

/** The app refused or could not answer; the next look tries again. */
export class AutopilotError extends Schema.TaggedError<AutopilotError>()("AutopilotError", {
  cause: Schema.Defect(),
}) {}

/** A thread whose last run stopped at a limit that has not refilled yet. */
export interface StoppedThread {
  readonly threadId: string;
  readonly runId: string;
  readonly accountId: string;
  readonly model: string;
  /** When the limit that stopped it refills, in epoch milliseconds; null when unknown. */
  readonly resetsAt: number | null;
}

export interface AutopilotPort {
  /** Kept by the sweep and read by "Auto", so that neither picks an account the other saw stop. */
  readonly emptied: Map<string, number>;
  /** Threads that have an account to go to and only wait for their turn; no phone hears of them. */
  readonly inLine: Set<string>;
  readonly preferences: Effect.Effect<Preferences>;
  readonly stoppedThreads: Effect.Effect<ReadonlyArray<StoppedThread>, AutopilotError>;
  /** Every account, with the model the thread would run there. */
  readonly accountsFor: (
    thread: StoppedThread,
  ) => Effect.Effect<ReadonlyArray<Account>, AutopilotError>;
  /** Continues the thread on `account`. A thread that moved on by itself meanwhile is left alone. */
  readonly carryOn: (
    thread: StoppedThread,
    account: Account,
    from: Account,
  ) => Effect.Effect<void, AutopilotError>;
}
