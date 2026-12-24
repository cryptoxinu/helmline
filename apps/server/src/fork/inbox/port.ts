// What the inbox needs from the app, in our words. `adapters/` answers with upstream's services.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { WaitingMessage } from "./contract.ts";

/** The app refused or could not answer. */
export class InboxError extends Schema.TaggedError<InboxError>()("InboxError", {
  cause: Schema.Defect(),
}) {}

/** A thread with a turn at work and messages behind it. */
export interface BusyThread {
  readonly threadId: string;
  /** When the turn began, in epoch milliseconds. */
  readonly turnSince: number;
  /** In the order of the queue. */
  readonly waiting: ReadonlyArray<WaitingMessage>;
}

export interface InboxPort {
  readonly busyThreads: Effect.Effect<ReadonlyArray<BusyThread>, InboxError>;
  /**
   * Hands one message to the running turn between two of its steps.
   * @returns false when this turn cannot take it; the message then stays where it was
   */
  readonly join: (threadId: string, runId: string) => Effect.Effect<boolean, InboxError>;
}
