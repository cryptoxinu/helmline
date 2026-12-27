// Records stay true whatever the clone's own settings, refs, links and attributes are.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import * as candidate from "../git/candidate.mjs";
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
  assert.ok(candidate.capture(fork.git)[0].startsWith(PATCH));
  assert.deepEqual(working(), []);
  fs.chmodSync(path.join(fork.folder, "fork/UPSTREAM"), 0o755);
  assert.throws(working, /fork\/UPSTREAM must be a plain file/);
});

test("whatever capture replaces or removes can be read back from Git", async (t) => {
  const { fork } = await withX(t);
  const draft = { "fork/patches/notes.md": "a draft\n" };
  fork.write(draft);
  assert.throws(() => candidate.capture(fork.git), /notes\.md is not a patch/);
  assert.equal(fork.read("fork/patches/notes.md"), "a draft\n");
  fork.remove("fork/patches/notes.md");
  fork.write({ [X]: OURS, [`${PATCH}/draft`]: "a draft\n" });
  assert.throws(() => candidate.capture(fork.git), /x\.patch\/draft is not a patch/);
  assert.equal(fork.read(`${PATCH}/draft`), "a draft\n");
  fs.rmSync(path.join(fork.folder, PATCH), { recursive: true });
  fork.write({ "fork/patches/é.patch": "my diff\n", [PATCH]: "my notes\n" });
  const shown = candidate.capture(fork.git).map((line) => {
    const id = /git show ([0-9a-f]{40})/.exec(line)[1];
    return fork.git.blob(id).toString("utf8");
  });
  assert.deepEqual(shown, ["my notes\n", "my diff\n"]);
});

test("a patch that was never committed outlives Git's cleaning; a committed one needs no copy", async (t) => {
  const { fork } = await captured(t);
  const kept = () => fork.run("for-each-ref", "--format=%(refname)", "refs/fork/before-capture");
  fork.commit("hook");
  fork.write({ [X]: "ours\nthree\n" });
  candidate.capture(fork.git);
  assert.equal(kept(), "");
  fork.write({ [PATCH]: "my notes\n" });
  candidate.capture(fork.git);
  fork.run("gc", "--quiet", "--prune=now");
  assert.equal(fork.run("show", `${kept()}:${PATCH}`), "my notes");
});

test("a same-size edit in the second of the last commit is seen", async (t) => {
  const { fork, working } = await withX(t);
  const index = path.join(fork.folder, ".git/index");
  const stamp = 1_700_000_000;
  fs.utimesSync(path.join(fork.folder, X), stamp, stamp);
  fork.run("add", X);
  fork.write({ [X]: "two\ntwo\n" });
  fs.utimesSync(path.join(fork.folder, X), stamp, stamp);
  fs.utimesSync(index, stamp, stamp);
  assert.equal(working()[0]?.[0], X);
});

test("capture never writes through a symlink", async (t) => {
  const { fork } = await withX(t);
  fork.write({ [X]: OURS });
  fs.mkdirSync(path.join(fork.folder, "fork/patches"));
  fs.symlinkSync("../../README.md", path.join(fork.folder, PATCH));
  assert.throws(() => candidate.capture(fork.git), /is a symlink/);
  assert.equal(fork.read("README.md"), "Ours\n");
});
