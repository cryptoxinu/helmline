// What the watch over starts needs from the app, in our words. `adapters/` answers with upstream's services.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { Start } from "./contract.ts";

/** The app could not answer. */
export class StartsError extends Schema.TaggedError<StartsError>()("StartsError", {
  cause: Schema.Defect(),
}) {}

export interface StartsPort {
  /** Every turn that shows "Starting" now. */
  readonly starting: Effect.Effect<ReadonlyArray<Start>, StartsError>;
  /** Ends a turn that has still not started, with the reason, and stops what was starting it. */
  readonly end: (start: Start, reason: string) => Effect.Effect<void, StartsError>;
}
