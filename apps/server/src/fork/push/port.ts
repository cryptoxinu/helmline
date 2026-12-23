// What telling a phone needs from the app and from Apple. `adapters/` answers.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { Card } from "@t3tools/fork-core/card";
import type { Moment, Note, Phone } from "./contract.ts";

/** A thread could not be read, or Apple could not be reached. */
export class PushError extends Schema.TaggedError<PushError>()("PushError", {
  cause: Schema.Defect(),
}) {}

export interface PushPort {
  /** Each call makes a new question: whether anything happened in a thread since it was last asked. */
  readonly makeTakeChange: () => Effect.Effect<boolean>;
  /** Those that can be reached; none without an Apple key. */
  readonly phones: Effect.Effect<ReadonlyArray<Phone>, PushError>;
  /** Of threads at work and those that ended in the last minutes. */
  readonly moments: Effect.Effect<ReadonlyArray<Moment>, PushError>;
  /** `gone` when the app is no longer on that phone. */
  readonly send: (phone: Phone, note: Note) => Effect.Effect<"sent" | "gone", PushError>;
  /** What this Mac's threads look like now, for the Lock Screen. */
  readonly card: Effect.Effect<Card, PushError>;
  /**
   * @param card null takes it off the Lock Screen
   * @param isNews whether it says something new, which Apple delivers at once
   */
  readonly showCard: (
    phone: Phone,
    card: Card | null,
    isNews: boolean,
  ) => Effect.Effect<"sent" | "gone", PushError>;
  readonly forget: (phone: Phone) => Effect.Effect<void, PushError>;
}
