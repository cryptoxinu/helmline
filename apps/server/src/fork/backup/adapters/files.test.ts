import * as NodeSqlite from "node:sqlite";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ServerConfig from "../../../config.ts";
import { BUILD_MIGRATION_HEAD } from "../../../persistence/Migrations.ts";
import * as ProcessRunner from "../../../processRunner.ts";
import { makePort } from "./files.ts";

const layer = Layer.mergeAll(
  ProcessRunner.layer,
  ServerConfig.layerTest(process.cwd(), { prefix: "backup-" }),
).pipe(Layer.provideMerge(NodeServices.layer));

/** A database at `version` that stays open, with its newest rows only in the log. */
const openAt = (version: number) =>
  Effect.gen(function* () {
    const { dbPath } = yield* ServerConfig.ServerConfig;
    const database = yield* Effect.acquireRelease(
      Effect.sync(() => new NodeSqlite.DatabaseSync(dbPath)),
      (open) => Effect.sync(() => open.close()),
    );
    database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA wal_autocheckpoint = 0;
      CREATE TABLE effect_sql_migrations (migration_id INTEGER, name TEXT);
      INSERT INTO effect_sql_migrations VALUES (${version}, 'last');
      CREATE TABLE notes (text TEXT);
      INSERT INTO notes VALUES ('first');
      PRAGMA wal_checkpoint;
      INSERT INTO notes VALUES ('only in the log');
    `);
    return database;
  });

const notesIn = (file: string) => {
  const database = new NodeSqlite.DatabaseSync(file);
  try {
    assert.strictEqual(database.prepare("PRAGMA integrity_check").get()?.integrity_check, "ok");
    return database
      .prepare("SELECT text FROM notes")
      .all()
      .map(({ text }) => text);
  } finally {
    database.close();
  }
};

it.effect("a copy holds what was written so far, and the app goes on writing", () =>
  Effect.gen(function* () {
    const { stateDir, settingsPath, dbPath } = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const database = yield* openAt(BUILD_MIGRATION_HEAD);
    yield* fs.writeFileString(settingsPath, "{}");
    const port = yield* makePort;
    assert.deepEqual(yield* port.names, []);
    yield* port.copy("one");
    database.exec("INSERT INTO notes VALUES ('later'); PRAGMA wal_checkpoint(TRUNCATE);");
    assert.deepEqual(yield* port.names, ["one"]);
    const folder = path.join(stateDir, "backups", "one");
    assert.deepEqual((yield* fs.readDirectory(folder)).toSorted(), [
      "settings.json",
      "statev2.sqlite",
      "statev2.sqlite-wal",
    ]);
    assert.deepEqual(notesIn(path.join(folder, path.basename(dbPath))), [
      "first",
      "only in the log",
    ]);
    // Nobody else on this computer reads along.
    assert.strictEqual((yield* fs.stat(path.join(stateDir, "backups"))).mode & 0o077, 0);
    yield* port.remove("one");
    assert.deepEqual(yield* port.names, []);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.effect("sees an upgrade coming, and none for a new or an equal database", () =>
  Effect.gen(function* () {
    const port = yield* makePort;
    assert.isNull(yield* port.upgrade);
    const database = yield* openAt(BUILD_MIGRATION_HEAD - 3);
    const to = BUILD_MIGRATION_HEAD;
    assert.deepEqual(yield* port.upgrade, { from: to - 3, to });
    database.exec(`INSERT INTO effect_sql_migrations VALUES (${to}, 'newest')`);
    assert.isNull(yield* port.upgrade);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.effect("a file that is no database leaves no copy behind", () =>
  Effect.gen(function* () {
    const { dbPath } = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(dbPath, "this is not a database, only text that is long enough");
    const port = yield* makePort;
    assert.strictEqual((yield* Effect.exit(port.upgrade))._tag, "Failure");
    assert.strictEqual((yield* Effect.exit(port.copy("one")))._tag, "Failure");
    assert.deepEqual(yield* port.names, []);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);
