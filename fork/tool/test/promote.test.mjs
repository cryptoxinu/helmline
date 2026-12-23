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

test("main moves to a candidate, and a folder that has main checked out follows", async (t) => {
  const { fork, one } = await twoCandidates(t);
  promoteTo(fork.git, { candidate: one.name, expect: "main" });
  assert.equal(fork.git.commitOf("main"), one.candidate);
  assert.equal(fork.run("status", "--porcelain"), "");
  assert.ok(fs.existsSync(path.join(fork.folder, "apps/web/src/links.ts")));
});

test("a stale expectation and a stale sibling are refused; both originals stay", async (t) => {
  const { fork, start, one, two } = await twoCandidates(t);
  promoteTo(fork.git, { candidate: one.name, expect: start });
  const refused = (options, reason) => assert.throws(() => promoteTo(fork.git, options), reason);
  refused({ candidate: two.name, expect: start }, /main is at/);
  refused({ candidate: two.name, expect: "main" }, /does not descend from main/);
  assert.equal(fork.git.commitOf("main"), one.candidate);
  assert.equal(fork.git.commitOf(two.name), two.candidate);
});

test("a candidate that fails a check, or a folder with changes, leaves main alone", async (t) => {
  const { fork, start, one } = await twoCandidates(t);
  const promote = (check) => promoteTo(fork.git, { candidate: one.name, expect: "main", check });
  assert.throws(() => promote(() => ["planted hit"]), /planted hit/);
  fork.write({ "README.md": "changed\n" });
  assert.throws(() => promote(), /uncommitted changes/);
  assert.equal(fork.git.commitOf("main"), start);
  assert.equal(fork.read("README.md"), "changed\n");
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
