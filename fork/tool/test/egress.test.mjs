import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { judge, readLog } from "../egress/index.mjs";

const HOOK = path.resolve(import.meta.dirname, "../egress/hook.cjs");

/** Runs `code` with the hook and returns what it wrote down and printed. */
function watched(t, code) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "egress-test-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const log = path.join(folder, "attempts.jsonl");
  const env = { PATH: process.env.PATH, NODE_OPTIONS: `--require ${HOOK}`, FK_EGRESS_LOG: log };
  const child = spawnSync(process.execPath, ["-e", code], { env, encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  return { hosts: readLog(log).map((attempt) => attempt.host), out: child.stdout.trim() };
}

test("a request, a lookup, a plain address and a child process are each caught", (t) => {
  const quiet = `.catch(() => {})`;
  assert.deepEqual(watched(t, `fetch("https://a.example/")${quiet}`).hosts, ["a.example"]);
  assert.deepEqual(watched(t, `require("dns").promises.lookup("b.example")${quiet}`).hosts, [
    "b.example",
  ]);
  assert.deepEqual(
    watched(t, `require("net").connect(443, "192.0.2.1").on("error", () => {})`).hosts,
    ["192.0.2.1"],
  );
  const child = `fetch("https://c.example/").catch(() => {})`;
  const parent = `require("child_process").spawnSync(process.execPath, ["-e", ${JSON.stringify(child)}])`;
  assert.deepEqual(watched(t, parent).hosts, ["c.example"]);
});

test("the attempt fails, and this computer stays reachable", (t) => {
  assert.equal(
    watched(t, `fetch("https://a.example/").catch((e) => console.log(e.cause.code))`).out,
    "ENOTFOUND",
  );
  const local = `const s = require("http").createServer((q, r) => r.end("here")).listen(0, "127.0.0.1", async () => {
    console.log(await (await fetch("http://127.0.0.1:" + s.address().port)).text()); s.close(); process.exit(0) })`;
  const { hosts, out } = watched(t, local);
  assert.deepEqual([hosts, out], [[], "here"]);
});

test("a host that is not listed is refused, a listed one is counted", () => {
  const attempts = [
    { host: "a.example", from: ["one"] },
    { host: "a.example", from: ["two"] },
    { host: "b.example", page: "/usage" },
  ];
  assert.deepEqual(judge(attempts, [{ host: "a.example", why: "because" }]), {
    allowed: { "a.example": { times: 2, from: ["one"] } },
    refused: { "b.example": { times: 1, from: "/usage" } },
  });
});
