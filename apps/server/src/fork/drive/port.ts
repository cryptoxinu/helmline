// What watching the drives needs from the app and the system. `adapters/` answers.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { Answer } from "./contract.ts";

export class DriveError extends Schema.TaggedError<DriveError>()("DriveError", {
  cause: Schema.Defect(),
}) {}

export interface DrivePort {
  /** Folders that the agents work in. */
  readonly folders: Effect.Effect<ReadonlyArray<string>, DriveError>;
  /**
   * Reads the drive in a process of its own, which may never end.
   * @returns what is known so far: null while the drive is silent
   */
  readonly ask: (drive: string) => Effect.Effect<() => Answer | null>;
}
