import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import * as candidate from "../git/candidate.mjs";
import { promote as promoteTo } from "../git/promote.mjs";
import { buildRepositories } from "./repositories.mjs";

async function twoCandidates(t) {
  const repos = buildRepositories(t);
  const { fork, upstream } = repos;
  const start = fork.git.commitOf("main");
  const sync = (tag, commit, onto) =>
    candidate.sync(fork.git, { upstream: upstream.git, tag, commit, onto });
  const one = await sync("v1.0.0", upstream.release("v1.0.0"));
  const two = await sync("v1.1.0", upstream.release("v1.1.0"));
  return { ...repos, start, one, two, sync };
}

test("main moves to a candidate; the files follow when main is checked out again", async (t) => {
  const { fork, one } = await twoCandidates(t);
  fork.promote(one.name);
  assert.equal(fork.git.commitOf("main"), one.candidate);
  assert.equal(fork.run("status", "--porcelain"), "");
  assert.ok(fs.existsSync(path.join(fork.folder, "apps/web/src/links.ts")));
});

test("a candidate that a folder has checked out is not rebuilt under it", async (t) => {
  const { fork, upstream, one, start } = await twoCandidates(t);
  const folder = path.join(fork.folder, "../on-candidate");
  fork.run("worktree", "add", "-q", folder, one.name);
  const commit = upstream.git.commitOf("v1.0.0");
  const options = { upstream: upstream.git, tag: "v1.0.0", commit, onto: start, replace: true };
  await assert.rejects(
    candidate.sync(fork.git, options),
    /v1\.0\.0 is checked out in .*on-candidate/,
  );
  assert.equal(fork.git.commitOf(one.name), one.candidate);
});

test("a stale expectation and a stale sibling are refused; both originals stay", async (t) => {
  const { fork, start, one, two } = await twoCandidates(t);
  fork.promote(one.name, { expect: start });
  assert.throws(() => fork.promote(two.name, { expect: start }), /main is at/);
  assert.throws(() => fork.promote(two.name), /does not descend from main/);
  assert.equal(fork.git.commitOf("main"), one.candidate);
  assert.equal(fork.git.commitOf(two.name), two.candidate);
});

test("a failed check, a checked-out main, or a main that moves meanwhile stops it", async (t) => {
  const { fork, start, one } = await twoCandidates(t);
  assert.throws(() => fork.promote(one.name, { check: () => ["planted hit"] }), /planted hit/);
  const options = { candidate: one.name, expect: "main" };
  assert.throws(() => promoteTo(fork.git, options), /main is checked out in .* switch --detach/);
  assert.equal(fork.git.commitOf("main"), start);
  const tree = fork.run("rev-parse", "main^{tree}");
  const other = fork.git.commitTree(tree, {
    message: "x",
    date: "1700000000 +0000",
    parents: [start],
  });
  const check = () => {
    fork.git.moveRef("refs/heads/main", { from: start, to: other });
    return [];
  };
  assert.throws(() => fork.promote(one.name, { check }), /update-ref failed/);
  assert.equal(fork.git.commitOf("main"), other);
});

test("an existing candidate is rebuilt only when asked", async (t) => {
  const { fork, upstream, one, sync } = await twoCandidates(t);
  await assert.rejects(sync("v1.0.0", one.pin.commit), /--replace/);
  const again = await candidate.sync(fork.git, {
    upstream: upstream.git,
    tag: "v1.0.0",
    commit: one.pin.commit,
    replace: true,
  });
  assert.equal(again.candidate, one.candidate);
});
