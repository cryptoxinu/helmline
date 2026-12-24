// Copies files of a database that is in use, as cheaply as the disk allows.
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect does not say how much is free.
import * as NodeFSP from "node:fs/promises";
import * as NodeSqlite from "node:sqlite";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Hex from "effect/encoding/Hex";
import * as ProcessRunner from "../../../processRunner.ts";
import { BackupError } from "../port.ts";

/** What tells one log of SQLite from the next. */
const LOG_HEAD_BYTES = 32;
const fromSystem = (cause: unknown) => new BackupError({ cause });

/** While this is open, SQLite keeps what is in the log until it is in the file; see `copyLog`. */
const holdStill = (file: string) =>
  Effect.acquireRelease(
    Effect.try({
      try: () => {
        const database = new NodeSqlite.DatabaseSync(file, { readOnly: true, timeout: 5000 });
        database.exec("BEGIN");
        database.prepare("SELECT count(*) FROM sqlite_schema").get();
        return database;
      },
      catch: fromSystem,
    }),
    (database) => Effect.sync(() => database.close()),
  );

export const statfs = (at: string) =>
  Effect.tryPromise({ try: () => NodeFSP.statfs(at), catch: fromSystem });

export const makeCopier = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const processes = yield* ProcessRunner.ProcessRunner;
  const isMac = (yield* HostProcess.Platform) === "darwin";

  /**
   * By another program: when this one closes a file of the database, the system drops SQLite's
   * locks on it. On a Mac the copy shares its blocks with the original until one of them changes,
   * so it is there at once and takes no room by itself. Only Apple's own `cp` can do that.
   */
  const copyFile = Effect.fnUntraced(function* (from: string, to: string) {
    const [command, flag] = isMac ? ["/bin/cp", "-c"] : ["cp", "--reflink=auto"];
    const args = [flag, from, to];
    const { code, stderr } = yield* processes.run({ command, args, timeout: "10 minutes" });
    if (code !== 0) return yield* Effect.fail(`cp ended with ${code}: ${stderr}`);
  });

  /** Whether a copy in `partial` shares its blocks: one Mac volume, of the kind it starts from. */
  const isShared = Effect.fnUntraced(function* (database: string, partial: string) {
    if (!isMac) return false;
    const [from, to] = [yield* fs.stat(database), yield* fs.stat(partial)];
    return from.dev === to.dev && (yield* statfs(partial)).type === (yield* statfs("/")).type;
  });

  /** SQLite starts the log anew with another head. A copy made across that would mix two logs. */
  const headOf = (log: string) =>
    fs.open(log).pipe(
      Effect.flatMap((file) => file.readAlloc(LOG_HEAD_BYTES)),
      Effect.map((head) => Option.match(head, { onNone: () => "", onSome: Hex.encode })),
      Effect.scoped,
    );
  const copyLog = Effect.fnUntraced(function* (from: string, to: string) {
    const head = yield* headOf(from);
    yield* copyFile(from, to);
    if ((yield* headOf(from)) !== head) return yield* Effect.fail("the log changed meanwhile");
  });

  const copyDatabase = Effect.fnUntraced(function* (database: string, copy: string) {
    yield* holdStill(database);
    // The log last: it also holds what SQLite moves into the file during the copy.
    yield* copyFile(database, copy);
    const log = `${database}-wal`;
    if (yield* fs.exists(log)) yield* copyLog(log, `${copy}-wal`);
  }, Effect.scoped);

  return { copyDatabase, copyFile, isShared };
});
