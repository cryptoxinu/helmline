// What the copies need from the app, in our words. `adapters/` answers with files and SQLite.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { Upgrade } from "./contract.ts";

export class BackupError extends Schema.TaggedError<BackupError>()("BackupError", {
  cause: Schema.Defect(),
}) {}

export interface BackupPort {
  /** What this build is about to change in the database, or null. Fails when it cannot be read. */
  readonly upgrade: Effect.Effect<Upgrade | null, BackupError>;
  /** Tells whoever waits for the start that the database is being worked on, so that they wait. */
  readonly announce: Effect.Effect<void>;
  /** The names in the folder of copies. */
  readonly names: Effect.Effect<ReadonlyArray<string>, BackupError>;
  /** Whole or not at all. The app may go on writing meanwhile. */
  readonly copy: (name: string) => Effect.Effect<void, BackupError>;
  readonly remove: (name: string) => Effect.Effect<void, BackupError>;
}
