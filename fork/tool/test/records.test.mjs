// Records stay true whatever the clone's own settings, refs, links and attributes are.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import * as candidate from "../git/candidate.mjs";
import { promote } from "../git/promote.mjs";
import { verifyTree } from "../git/verify.mjs";
import { accepted, buildRepositories } from "./repositories.mjs";

const X = "x";
const PATCH = "fork/patches/x.patch";
const OURS = "ours\ntwo\n";
const withX = (t, files) => accepted(t, { [X]: "one\ntwo\n", ...files });

async function captured(t, files) {
  const repos = await withX(t, files);
  repos.fork.write({ [X]: OURS });
  candidate.capture(repos.fork.git);
  return repos;
}

test("a clone's own settings change neither a base commit nor a patch", async (t) => {
  const { fork, upstream, first, working } = await withX(t, { "é.txt": "old\n" });
  fork.run("config", "i18n.commitEncoding", "ISO-8859-1");
  const again = await candidate.rederive(fork.git, { upstream: upstream.git, commit: "main" });
  assert.equal(again.rebuilt, first.pin.base);
  fork.write({ "é.txt": "new\n" });
  candidate.capture(fork.git);
  fork.run("config", "core.quotePath", "false");
  fork.run("config", "diff.interHunkContext", "9");
  assert.deepEqual(working(), []);
});

test("a candidate that is a symbolic ref is refused; main stays", async (t) => {
  const { fork, upstream, first, sync } = await withX(t);
  const before = fork.git.commitOf("main");
  const commit = upstream.release("v1.1.0");
  fork.run("symbolic-ref", "refs/heads/candidate/v1.1.0", "refs/heads/main");
  await assert.rejects(sync("v1.1.0", commit, { replace: true }), /is a symbolic ref/);
  assert.equal(fork.git.commitOf("main"), before);
  const tag = `refs/tags/base/${first.pin.digest.slice(0, 16)}`;
  fork.run("symbolic-ref", tag, "refs/heads/main");
  assert.throws(() => fork.git.createRef(tag, before), /is a symbolic ref/);
});

test("a promotion that would overwrite an untracked or ignored file moves nothing", async (t) => {
  const { fork, upstream } = buildRepositories(t);
  const commit = upstream.release("v1.0.0", { [X]: "one\n" });
  const options = { upstream: upstream.git, tag: "v1.0.0", commit };
  const { name } = await candidate.sync(fork.git, options);
  const start = fork.git.commitOf("main");
  const refused = (reason) => {
    assert.throws(() => promote(fork.git, { candidate: name, expect: "main" }), reason);
    assert.equal(fork.git.commitOf("main"), start);
    assert.equal(fork.read(X), "private\n");
  };
  fork.run("config", "status.showUntrackedFiles", "no");
  fork.write({ [X]: "private\n" });
  refused(/uncommitted changes/);
  fork.write({ ".git/info/exclude": "x\n" });
  refused(/merge failed/);
});

test("a patch without its edit stops the next base; so does one before the first", async (t) => {
  const { fork, upstream, sync } = await captured(t);
  fork.write({ [X]: "one\ntwo\n" });
  const rebase = candidate.rebase(fork.git, { upstream: upstream.git });
  await assert.rejects(rebase, /x\.patch: patches a file that is unchanged/);
  fork.commit("lost edit");
  await assert.rejects(sync("v1.1.0", upstream.release("v1.1.0")), /unchanged/);

  const fresh = buildRepositories(t);
  fresh.fork.write({ [PATCH]: "orphan\n" });
  fresh.fork.commit("orphan");
  assert.equal(verifyTree(fresh.fork.git, "main").problems[0][0], PATCH);
  const commit = fresh.upstream.release("v1.0.0");
  const options = { upstream: fresh.upstream.git, tag: "v1.0.0", commit };
  await assert.rejects(candidate.sync(fresh.fork.git, options), /x\.patch/);
});

test("when upstream makes the same change, our patch is gone", async (t) => {
  const { fork, upstream, sync } = await captured(t);
  fork.commit("hook");
  const next = await sync("v1.0.1", upstream.release("v1.0.1", { [X]: OURS }));
  assert.ok(!fork.git.entries(next.candidate).has(PATCH));
  assert.deepEqual(verifyTree(fork.git, next.candidate).problems, []);
});

test("a path with a line break has an owner like any other", async (t) => {
  const { fork, working } = await withX(t, { "line\nbreak": "hi\n" });
  fork.write({ "line\nbreak": "bye\n" });
  candidate.capture(fork.git);
  assert.deepEqual(working(), []);
});

test("upstream's attributes and ignore rules do not reach our patches", async (t) => {
  const files = {
    [X]: "one\r\ntwo\r\n",
    ".gitattributes": "*.patch text eol=lf\n",
    ".gitignore": "*.patch\n",
  };
  const { fork, working } = await withX(t, files);
  const edit = { [X]: "ours\r\ntwo\r\n" };
  fork.write(edit);
  assert.throws(() => candidate.capture(fork.git), /Git does not store the patches as written/);
  fork.write({ "fork/.gitattributes": "patches/** -text\n", "fork/.gitignore": "!patches/**\n" });
  candidate.capture(fork.git);
  assert.deepEqual(working(), []);
  fork.commit("hook");
  assert.deepEqual(verifyTree(fork.git, "main").problems, []);
});

test("a patch or a pin with another mode fails", async (t) => {
  const { fork, working } = await captured(t);
  fs.chmodSync(path.join(fork.folder, PATCH), 0o755);
  assert.deepEqual(working(), [[PATCH, "a patch must be a plain file"]]);
  assert.deepEqual(candidate.capture(fork.git), [PATCH]);
  assert.deepEqual(working(), []);
  fs.chmodSync(path.join(fork.folder, "fork/UPSTREAM"), 0o755);
  assert.throws(working, /fork\/UPSTREAM must be a plain file/);
});

test("capture never writes through a symlink", async (t) => {
  const { fork } = await withX(t);
  fork.write({ [X]: OURS });
  fs.mkdirSync(path.join(fork.folder, "fork/patches"));
  fs.symlinkSync("../../README.md", path.join(fork.folder, PATCH));
  assert.throws(() => candidate.capture(fork.git), /is a symlink/);
  assert.equal(fork.read("README.md"), "Ours\n");
});
