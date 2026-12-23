// What telling a phone needs from the app and from Apple. `adapters/` answers.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { Moment, Note, Phone } from "./contract.ts";

/** A thread could not be read, or Apple could not be reached. */
export class PushError extends Schema.TaggedError<PushError>()("PushError", {
  cause: Schema.Defect(),
}) {}

export interface PushPort {
  /** Whether anything happened in a thread since this was last asked. */
  readonly takeChange: Effect.Effect<boolean>;
  /** Those that can be reached; none without an Apple key. */
  readonly phones: Effect.Effect<ReadonlyArray<Phone>, PushError>;
  /** Of threads at work and those that ended in the last minutes. */
  readonly moments: Effect.Effect<ReadonlyArray<Moment>, PushError>;
  /** `gone` when the app is no longer on that phone. */
  readonly send: (phone: Phone, note: Note) => Effect.Effect<"sent" | "gone", PushError>;
  readonly forget: (phone: Phone) => Effect.Effect<void, PushError>;
}
