import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import * as candidate from "../git/candidate.mjs";
import { verifyTree } from "../git/verify.mjs";
import { buildRepositories, HOOK, SERVER, serverSource } from "./repositories.mjs";

const PATCH = `fork/patches/${SERVER}.patch`;

async function accepted(t) {
  const repos = buildRepositories(t);
  const commit = repos.upstream.release("v1.0.0", {
    [SERVER]: serverSource({}),
    "a/b__c.ts": "export const one = 1;\n",
    "a/b/c.ts": "export const two = 2;\n",
  });
  const { fork, upstream } = repos;
  const sync = (tag, sha) => candidate.sync(fork.git, { upstream: upstream.git, tag, commit: sha });
  const first = await sync("v1.0.0", commit);
  candidate.promote(fork.git, { candidate: first.name, expect: "main" });
  const staged = () => verifyTree(fork.git, fork.git.snapshot({ staged: true })).problems;
  const working = () => verifyTree(fork.git, fork.git.snapshot({ staged: false })).problems;
  return { ...repos, sync, staged, working };
}

const hooked = serverSource({ top: `${HOOK}\nexport const top = 1;` });

test("an uncaptured edit fails with the file and the fix; capturing it passes", async (t) => {
  const { fork, working } = await accepted(t);
  fork.write({ [SERVER]: hooked });
  assert.deepEqual(working(), [[SERVER, "edited without a patch; run ./fk capture"]]);
  assert.deepEqual(candidate.capture(fork.git), [PATCH]);
  assert.deepEqual(working(), []);
  assert.match(fork.read(PATCH), /^diff --git a\/apps\/server\/src\/server\.ts b\//);
  assert.deepEqual(candidate.capture(fork.git), [], "a second capture changes nothing");
});

test("a reason on top of a patch is kept; any other edit to a patch fails", async (t) => {
  const { fork, working } = await accepted(t);
  fork.write({ [SERVER]: hooked });
  candidate.capture(fork.git);
  const patch = fork.read(PATCH);
  fork.write({ [PATCH]: `# why: our panel plugs in here\n${patch}` });
  assert.deepEqual(working(), []);
  fork.write({ [SERVER]: hooked.replace("top = 1", "top = 2") });
  candidate.capture(fork.git);
  assert.match(fork.read(PATCH), /^# why: our panel plugs in here\ndiff --git/);
  fork.write({ [PATCH]: patch.replace("+import", "+ import") });
  assert.match(working()[0][1], /does not match the source/);
});

test("undoing an edit removes its patch", async (t) => {
  const { fork, working } = await accepted(t);
  const before = fork.read(SERVER);
  fork.write({ [SERVER]: hooked });
  candidate.capture(fork.git);
  fork.write({ [SERVER]: before });
  assert.match(working()[0][1], /unchanged/);
  assert.deepEqual(candidate.capture(fork.git), [`${PATCH} (removed)`]);
  assert.deepEqual(working(), []);
});

test("mode changes are captured; deletions, renames and stray files are refused", async (t) => {
  const { fork, working } = await accepted(t);
  fs.chmodSync(path.join(fork.folder, SERVER), 0o755);
  candidate.capture(fork.git);
  assert.match(fork.read(PATCH), /old mode 100644\nnew mode 100755/);
  assert.deepEqual(working(), []);
  fork.remove("a/b/c.ts");
  fork.write({ "a/moved.ts": "export const two = 2;\n" });
  assert.throws(
    () => candidate.capture(fork.git),
    /a\/b\/c\.ts: deleted[^]*a\/moved\.ts: new file/,
  );
  assert.equal(working().length, 2);
});

test("two files whose names would collide when flattened get two patches", async (t) => {
  const { fork, working } = await accepted(t);
  fork.write({ "a/b__c.ts": "export const one = 3;\n", "a/b/c.ts": "export const two = 3;\n" });
  const files = ["fork/patches/a/b/c.ts.patch", "fork/patches/a/b__c.ts.patch"];
  assert.deepEqual(candidate.capture(fork.git).sort(), files);
  assert.deepEqual(working(), []);
});

test("staged mode ignores unstaged edits; commit mode ignores both", async (t) => {
  const { fork, staged, working } = await accepted(t);
  fork.write({ [SERVER]: hooked });
  assert.deepEqual(staged(), []);
  assert.equal(working().length, 1);
  fork.run("add", SERVER);
  assert.equal(staged().length, 1);
  assert.deepEqual(verifyTree(fork.git, "HEAD").problems, []);
});

test("over budget fails, in files and in lines", async (t) => {
  const { fork, working } = await accepted(t);
  const extra = Array.from({ length: 11 }, (_, i) => `export const more${i} = 1;`).join("\n");
  fork.write({ [SERVER]: serverSource({ bottom: `export const end = 1;\n${extra}` }) });
  candidate.capture(fork.git);
  assert.deepEqual(working(), [["budget", "11 patched lines, 10 at most"]]);
  const small = { [SERVER]: hooked, "a/b/c.ts": "export {};\n", "a/b__c.ts": "export {};\n" };
  fork.write(small);
  candidate.capture(fork.git);
  assert.deepEqual(working(), [["budget", "3 patched files, 2 at most"]]);
});

test("an upstream change beside our hook is merged; one on top of it stops", async (t) => {
  const { fork, upstream, sync } = await accepted(t);
  fork.write({ [SERVER]: hooked });
  candidate.capture(fork.git);
  const tip = fork.commit("hook");
  const beside = { [SERVER]: serverSource({ bottom: "export const end = 2;" }) };
  const next = await sync("v1.1.0", upstream.release("v1.1.0", beside));
  const merged = fork.run("show", `${next.candidate}:${SERVER}`);
  assert.ok(merged.includes(HOOK) && merged.includes("end = 2"));
  assert.deepEqual(verifyTree(fork.git, next.candidate).problems, []);

  const refs = fork.run("for-each-ref");
  const over = upstream.release("v1.2.0", {
    [SERVER]: serverSource({ top: "export const top = 9;" }),
  });
  await assert.rejects(sync("v1.2.0", over), /server\.ts: our edit and upstream's change overlap/);
  fs.rmSync(path.join(upstream.folder, SERVER));
  await assert.rejects(sync("v1.3.0", upstream.release("v1.3.0")), /deleted or renamed/);
  assert.equal(fork.run("for-each-ref"), refs);
  assert.equal(fork.git.commitOf("main"), tip);
});

test("two branches on one file: the second fails until it is captured on the new tip", async (t) => {
  const { fork, working } = await accepted(t);
  const edit = (from, to) => fork.write({ [SERVER]: fork.read(SERVER).replace(from, to) });
  fork.run("switch", "-qc", "one");
  edit("export const top = 1;", `${HOOK}\nexport const top = 1;`);
  candidate.capture(fork.git);
  fork.commit("one");
  fork.run("switch", "-q", "main");
  fork.run("switch", "-qc", "two");
  edit("export const end = 1;", "export const end = 1;\nhook();");
  candidate.capture(fork.git);
  fork.commit("two");
  const merge = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "merge", "-q", "one"];
  assert.throws(() => execFileSync("git", ["-C", fork.folder, ...merge], { stdio: "pipe" }));
  assert.match(fork.read(PATCH), /<<<<<<</, "only the patch file conflicts");
  assert.ok(!fork.read(SERVER).includes("<<<<"));
  fork.run("checkout", "--theirs", PATCH);
  assert.match(working()[0][1], /does not match the source/);
  candidate.capture(fork.git);
  assert.deepEqual(working(), []);
  assert.match(fork.read(PATCH), /\+hook\(\);/);
  assert.match(fork.read(PATCH), /\+import \{ hook \}/);
});
