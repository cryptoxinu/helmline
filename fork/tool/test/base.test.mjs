import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { test } from "node:test";
import * as candidate from "../git/candidate.mjs";
import { Git } from "../git/git.mjs";
import { replay } from "../git/replay.mjs";
import { verifyTree } from "../git/verify.mjs";
import * as fixture from "./fixture.mjs";
import { buildRepositories, SERVER, serverSource } from "./repositories.mjs";

const problemsOf = (git, tree) => verifyTree(git, tree).problems;

/** An upstream release, its candidate, and our main moved to it. */
async function accepted(t) {
  const repos = buildRepositories(t);
  const commit = repos.upstream.release("v1.0.0", { [SERVER]: serverSource({}) });
  const options = { upstream: repos.upstream.git, tag: "v1.0.0", commit };
  const first = await candidate.sync(repos.fork.git, options);
  repos.fork.promote(first.name);
  return { ...repos, first, commit };
}

test("two clones at two times build the same base and the same candidate tree", async (t) => {
  const { dir, upstream, fork } = buildRepositories(t);
  const commit = upstream.release("v1.0.0");
  const copies = { upstream: path.join(dir, "up2"), fork: path.join(dir, "fork2") };
  execFileSync("git", ["clone", "-q", upstream.folder, copies.upstream]);
  execFileSync("git", ["clone", "-q", fork.folder, copies.fork]);
  const sync = (repo, from) =>
    candidate.sync(new Git(repo), { upstream: new Git(from), tag: "v1.0.0", commit });
  const a = await sync(fork.folder, upstream.folder);
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2031, 0, 1) });
  const b = await sync(copies.fork, copies.upstream);
  assert.equal(a.pin.base, b.pin.base);
  assert.equal(a.candidate, b.candidate);
  assert.deepEqual(problemsOf(fork.git, a.candidate), []);
});

test("a base has no parent, no person's name, and names its inputs", async (t) => {
  const { fork, first, commit } = await accepted(t);
  const text = fork.run("show", "-s", "--format=%P|%an|%ae|%cn|%ce|%cI%n%B", first.pin.base);
  const [head, ...body] = text.split("\n");
  const bot = "fork-bot|fork-bot@example.invalid";
  assert.equal(head, `|${bot}|${bot}|2026-01-01T00:00:00Z`);
  assert.ok(body.includes(`Upstream-Commit: ${commit}`));
  assert.ok(body.includes(`Input-Digest: ${first.pin.digest}`));
});

test("upstream's objects never enter our repository", async (t) => {
  const { fork, commit } = await accepted(t);
  assert.equal(fork.git.succeeds(["cat-file", "-e", commit]), false);
});

test("a changed rule gives a new tag and leaves the old one", async (t) => {
  const { fork, upstream, first } = await accepted(t);
  fork.write({
    "fork/identity.json": fork.read("fork/identity.json").replace("Forklab", "Newlab"),
  });
  assert.match(
    problemsOf(fork.git, fork.git.snapshot({ staged: false }))[0][1],
    /run \.\/fk rebase/,
  );
  const second = await candidate.rebase(fork.git, { upstream: upstream.git });
  assert.notEqual(second.pin.base, first.pin.base);
  assert.deepEqual(problemsOf(fork.git, second.candidate), []);
  assert.equal(fork.run("tag", "--list", "base/*").split("\n").length, 2);
  assert.match(fork.run("show", `${second.candidate}:apps/server/src/größe und maß.ts`), /Newlab/);
  const again = await candidate.rederive(fork.git, {
    upstream: upstream.git,
    commit: second.candidate,
  });
  assert.ok(again.matches);
});

test("a change to a gate leaves the base as it is", async (t) => {
  const { fork, upstream, first } = await accepted(t);
  fork.write({
    "fork/gates/budget.json": `{ "maxFiles": 1, "maxLines": 1 }`,
    "fork/tool/x.mjs": "",
  });
  const next = await candidate.rebase(fork.git, { upstream: upstream.git });
  assert.equal(next.pin.base, first.pin.base);
});

test("the tool refuses to move a base tag", async (t) => {
  const { fork, first } = await accepted(t);
  const tag = `refs/tags/base/${first.pin.digest.slice(0, 16)}`;
  assert.throws(() => fork.git.createRef(tag, fork.git.commitOf("main")), /never moves/);
});

test("a fresh shallow clone gets the base by its tag and then verifies offline", async (t) => {
  const { dir, fork, first } = await accepted(t);
  const folder = path.join(dir, "shallow");
  execFileSync("git", [
    "clone",
    "-q",
    "--depth",
    "1",
    "--no-tags",
    `file://${fork.folder}`,
    folder,
  ]);
  const clone = new Git(folder);
  const tag = `base/${first.pin.digest.slice(0, 16)}`;
  assert.throws(() => verifyTree(clone, "HEAD"), new RegExp(`git fetch origin tag ${tag}`));
  execFileSync("git", ["-C", folder, "fetch", "-q", "--depth", "1", "origin", "tag", tag]);
  assert.deepEqual(problemsOf(clone, "HEAD"), []);
});

test("rules that do not fit upstream leave no candidate, no tag and main as it was", async (t) => {
  const { fork, upstream } = await accepted(t);
  const before = fork.run("for-each-ref");
  const commit = upstream.release("v1.1.0", {
    "apps/server/src/key.ts": "export const key = 1;\n",
  });
  const options = { upstream: upstream.git, tag: "v1.1.0", commit };
  await assert.rejects(candidate.sync(fork.git, options), /\[key\]/);
  assert.equal(fork.run("for-each-ref"), before);
});

test("a tag that moved, a nightly and a release off our line are refused", async (t) => {
  const { fork, upstream, commit } = await accepted(t);
  const sync = (tag, sha) => candidate.sync(fork.git, { upstream: upstream.git, tag, commit: sha });
  const next = upstream.release("v1.1.0");
  await assert.rejects(sync("v1.1.0", commit), /is not at/);
  upstream.release("v1.2.0-nightly.1");
  await assert.rejects(sync("v1.2.0-nightly.1", next), /not a stable release/);
  const git = (...args) => execFileSync("git", ["-C", upstream.folder, ...args], { stdio: "pipe" });
  git("checkout", "-q", "--orphan", "other");
  await assert.rejects(sync("v2.0.0", upstream.release("v2.0.0")), /does not descend/);
});

test("this repository's inputs cover the transform and nothing else", async () => {
  const { inputDigest } = await import("../git/base.mjs");
  const entries = new Map([
    ["fork/tool/transform/index.mjs", { mode: "100644", id: "a" }],
    ["fork/tool/gate/index.mjs", { mode: "100644", id: "a" }],
    ["fork/toolchain/package-lock.json", { mode: "100644", id: "a" }],
  ]);
  const before = inputDigest(entries, "c");
  entries.set("fork/tool/gate/index.mjs", { mode: "100644", id: "b" });
  assert.equal(inputDigest(entries, "c"), before);
  // The lockfile chooses the formatter, which writes most of the changed bytes.
  entries.set("fork/toolchain/package-lock.json", { mode: "100644", id: "b" });
  assert.notEqual(inputDigest(entries, "c"), before);
  entries.set("fork/toolchain/package-lock.json", { mode: "100644", id: "a" });
  entries.set("fork/tool/transform/index.mjs", { mode: "100755", id: "a" });
  assert.notEqual(inputDigest(entries, "c"), before);
  assert.ok(fixture.FORK.endsWith("fork"));
});

test("a replay names the rules a release would have broken, and moves nothing", async (t) => {
  const { upstream, fork } = buildRepositories(t);
  upstream.release("v1.0.0");
  upstream.release("v1.0.1", { "apps/web/src/telemetry.ts": "export const other = 1;\n" });
  const before = fork.run("for-each-ref");
  const options = { upstream: upstream.git, tags: ["v1.0.0", "v1.0.1"] };
  const { releases } = await replay(fork.git, options);
  assert.deepEqual(releases[0].rulesToRepair, []);
  assert.deepEqual(
    releases[1].rulesToRepair.map(({ rule }) => rule),
    ["telemetry", "domain"],
  );
  assert.equal(fork.run("for-each-ref"), before);
});
