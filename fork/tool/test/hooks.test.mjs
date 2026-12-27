import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { editsByFile } from "../../rules/index.mjs";
import { namesFrom } from "../../rules/names.mjs";
import { checkHooks, countHooks, strictest } from "../gate/hooks.mjs";
import { withFork } from "../git/base.mjs";
import { loadRules } from "../transform/index.mjs";
import { FORK } from "./fixture.mjs";
import { buildRepositories } from "./repositories.mjs";

const edit = (file) => ({ kind: "anchored", id: "x", file, find: "a", to: "b" });
const either = (...files) => ({ kind: "anyOf", id: "x", options: files.map(edit) });
const kinds = { names: ["identity"] };
const rules = {
  identity: [edit("a.ts"), edit("n.ts")],
  plan: [edit("a.ts"), edit("a.ts"), edit("b.ts")],
  phone: [either("b.ts", "c.ts")],
};
const texts = (budget) =>
  checkHooks(rules, { kinds, ...budget }).hits.map(({ rule, text }) => `${rule}: ${text}`);

test("edits are counted by what they are for, and a file once in a total", () => {
  const { hits, lines } = checkHooks(rules, { kinds, maxEdits: 4, maxFiles: 3 });
  assert.deepEqual(hits, []);
  assert.deepEqual(lines, [
    "features: 4 edits in 3 upstream files (at most 4 in 3)",
    "  plan.mjs 3 in 2",
    "  phone.mjs 1 in 2",
    "names: 2 edits in 2 upstream files",
    "all rules: 6 edits in 4 upstream files",
  ]);
});

test("one edit or one file above the ceiling fails; a missing ceiling does too", () => {
  assert.deepEqual(texts({ maxEdits: 3, maxFiles: 3 }), [
    "hooks: the rules for features have 4 edits, 3 at most",
  ]);
  assert.deepEqual(texts({ maxEdits: 4, maxFiles: 2 }), [
    "hooks: the rules for features have 3 upstream files, 2 at most",
  ]);
  assert.equal(texts({}).length, 2);
});

test("a new rule file is a feature until budget.json says otherwise; one that is gone is an error", () => {
  assert.equal(countHooks({ new: [edit("a.ts")] }, {})[0].kind, "features");
  assert.throws(() => countHooks(rules, { names: ["old"] }), /without edits: old/);
});

test("the rules of a commit are read from that commit, not from the folder", async (t) => {
  const { fork } = buildRepositories(t);
  const file = "fork/rules/probe.mjs";
  const of = (tree) =>
    withFork(fork.git, tree, async (forkDir) => {
      const { edits } = await import(pathToFileURL(path.join(forkDir, "rules/probe.mjs")).href);
      return edits;
    });
  fork.write({ [file]: "export const edits = 1;\n" });
  const committed = fork.commit("one edit");
  fork.write({ [file]: "export const edits = 2;\n" });
  assert.equal(await of(committed), 1);
  assert.equal(await of(fork.git.snapshot({ staged: false })), 2);
});

test("every edit that the tool applies is counted", async () => {
  const identity = JSON.parse(fs.readFileSync(path.join(FORK, "identity.json"), "utf8"));
  const { hooks } = JSON.parse(fs.readFileSync(path.join(FORK, "gates/budget.json"), "utf8"));
  const counts = countHooks(editsByFile(namesFrom(identity)), hooks.kinds);
  const { edits } = await loadRules(FORK);
  assert.equal(
    counts.reduce((sum, count) => sum + count.edits, 0),
    edits.length,
  );
});

test("a commit can lower the ceiling it is held against, never raise it or leave it", () => {
  const own = { maxEdits: 5, maxFiles: 3, kinds: { names: ["identity"] } };
  const raised = {
    maxEdits: 9,
    maxFiles: 2,
    kinds: { names: ["identity", "stops"], extra: ["plan"] },
  };
  assert.deepEqual(strictest(raised, own), {
    maxEdits: 5,
    maxFiles: 2,
    kinds: { names: ["identity"], extra: [] },
  });
  const rules = { identity: [{ file: "a" }], stops: [{ file: "b" }], plan: [{ file: "c" }] };
  const { hits } = checkHooks(rules, strictest(raised, { ...own, maxEdits: 1 }));
  assert.match(hits[0].text, /have 2 edits, 1 at most/);
});
