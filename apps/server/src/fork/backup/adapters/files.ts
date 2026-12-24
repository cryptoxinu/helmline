// The copies on this computer's disk: a folder for each, beside the database.
import { DATABASE_MIGRATIONS_STARTED_MESSAGE } from "@t3tools/shared/databaseMigrationLog";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ServerConfig from "../../../config.ts";
import { recordedMigrations } from "../../../persistence/databaseMigrationHead.ts";
import { BUILD_MIGRATION_HEAD } from "../../../persistence/Migrations.ts";
import * as ProcessRunner from "../../../processRunner.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import { BackupError, type BackupPort } from "../port.ts";
import { makeCopier, statfs } from "./copier.ts";

const GIB = 1024 ** 3;
/** Room that a copy leaves on the disk for everything else. */
const LEAVE_FREE = 2 * GIB;
/** The name of a copy that is not finished. */
const PARTIAL = "partial";

const inOurWords = Effect.mapError((cause: unknown) => new BackupError({ cause }));

/** The newest change that a database holds; null for a new one, undefined when it is unreadable. */
const versionOf = (file: string): number | null | undefined => {
  const recorded = recordedMigrations(file);
  if (recorded === null || "message" in recorded) return undefined;
  return recorded.length === 0 ? null : Math.max(...recorded.map(({ id }) => id));
};

export const makePort = Effect.gen(function* () {
  const { dbPath, stateDir, settingsPath, keybindingsConfigPath } =
    yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { copyDatabase, copyFile, isShared } = yield* makeCopier;
  const folder = path.join(stateDir, "backups");

  const fill = Effect.fnUntraced(function* (partial: string) {
    // SQLite keeps the log beside the real file, not beside a link to it.
    const database = yield* fs.realPath(dbPath);
    const copy = path.join(partial, path.basename(dbPath));
    const { bavail, bsize } = yield* statfs(partial);
    const { size } = yield* fs.stat(database);
    const needed = LEAVE_FREE + ((yield* isShared(database, partial)) ? 0 : Number(size));
    if (bavail * bsize < needed) return yield* Effect.fail("the disk is almost full");
    yield* copyDatabase(database, copy);
    for (const file of [settingsPath, keybindingsConfigPath])
      if (yield* fs.exists(file)) yield* copyFile(file, path.join(partial, path.basename(file)));
    const version = versionOf(copy);
    if (version === undefined || version !== versionOf(database))
      return yield* Effect.fail("the copy cannot be read");
    // Made by reading the copy; SQLite writes it again when the copy is put to use.
    yield* fs.remove(`${copy}-shm`, { force: true });
  });

  return {
    upgrade: Effect.gen(function* () {
      if (!(yield* fs.exists(dbPath))) return null;
      const from = versionOf(dbPath);
      if (from === undefined) return yield* Effect.fail("the database cannot be read");
      return from !== null && from < BUILD_MIGRATION_HEAD
        ? { from, to: BUILD_MIGRATION_HEAD }
        : null;
    }).pipe(inOurWords),
    announce: Effect.log(DATABASE_MIGRATIONS_STARTED_MESSAGE),
    names: Effect.gen(function* () {
      return (yield* fs.exists(folder)) ? yield* fs.readDirectory(folder) : [];
    }).pipe(inOurWords),
    copy: Effect.fnUntraced(function* (name: string) {
      const partial = path.join(folder, PARTIAL);
      yield* fs.remove(partial, { recursive: true, force: true });
      // Threads are private: nobody but the owner may look in.
      yield* fs.makeDirectory(folder, { recursive: true, mode: 0o700 });
      yield* fs.makeDirectory(partial, { mode: 0o700 });
      yield* fill(partial).pipe(
        Effect.tapCause(() => fs.remove(partial, { recursive: true, force: true })),
      );
      yield* fs.rename(partial, path.join(folder, name));
    }, inOurWords),
    remove: (name: string) =>
      fs.remove(path.join(folder, name), { recursive: true }).pipe(inOurWords),
  } satisfies BackupPort;
});

/** @param start makes the look that the scheduler repeats */
export const layer = <E>(start: (port: BackupPort) => () => Effect.Effect<void, E>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const scheduler = yield* Scheduler.Scheduler;
      const look = start(yield* makePort);
      yield* scheduler.register("backup", Effect.suspend(look));
    }),
  ).pipe(Layer.provide(ProcessRunner.layer));
