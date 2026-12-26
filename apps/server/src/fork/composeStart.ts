// What runs before the server's own modules load. Kept apart from `compose.ts`, which would load all of them.
import * as Effect from "effect/Effect";
import * as Backup from "./backup/adapters/files.ts";
import * as backup from "./backup/keeper.ts";

/** The way back: a copy of the database as the last build left it. */
export const copyBeforeUpgrade = Backup.makePort.pipe(Effect.flatMap(backup.copyBeforeUpgrade));
