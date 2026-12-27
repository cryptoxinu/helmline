// What the watch over the network needs from the app and the Mac, in our words.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** The app could not answer. */
export class ConnectionError extends Schema.TaggedError<ConnectionError>()("ConnectionError", {
  cause: Schema.Defect(),
}) {}

export interface ConnectionPort {
  /** Whether a turn that failed within `outageMs` has a try due within `soonMs`. */
  readonly isTryDue: (soonMs: number, outageMs: number) => Effect.Effect<boolean, ConnectionError>;
  /** Whether any provider can be found on the network. */
  readonly isOnline: Effect.Effect<boolean>;
  /** Moves those tries to `soonMs` from now. */
  readonly putOff: (soonMs: number, outageMs: number) => Effect.Effect<void, ConnectionError>;
}
