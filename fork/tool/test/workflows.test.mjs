// What every workflow must keep to: this is a public repository that builds upstream's code.
import * as assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { scratch } from "./fixture.mjs";

const FOLDER = path.resolve(import.meta.dirname, "../../../.github/workflows");
/** The jobs of these push a branch or a list, open a pull request or an issue; nothing else may write. */
const MAY_WRITE = ["fork-baseline.yml", "fork-models.yml", "fork-radar.yml", "fork-sync.yml"];

const workflows = fs.readdirSync(FOLDER).map((name) => ({
  name,
  text: fs.readFileSync(path.join(FOLDER, name), "utf8"),
}));

/** @returns what is wrong with one workflow */
function problems({ name, text }) {
  const found = [];
  if (!/^fork-[\w-]+\.yml$/.test(name)) found.push("not one of ours");
  for (const [, action] of text.matchAll(/uses: (\S+)/g)) {
    if (!/@[0-9a-f]{40}$/.test(action)) found.push(`${action} is not pinned to a commit`);
  }
  if (/pull_request_target|workflow_run/.test(text)) found.push("runs with rights for a stranger");
  if (!/^permissions:\n {2}contents: read\n/m.test(text)) found.push("does not start read-only");
  if (/: write$/m.test(text) && !MAY_WRITE.includes(name)) found.push("asks for write access");
  if (/\bsecrets\./.test(text)) found.push("uses a secret");
  // Text from outside must reach a script as a variable, never as part of the script.
  const scripts = text.match(/run: (?:\|\n(?: {10}.*\n?)+|.*)/g) ?? [];
  if (scripts.some((script) => /\$\{\{(?!\s*(?:matrix|strategy)\.)/.test(script)))
    found.push("puts outside text in a script");
  return found;
}

for (const workflow of workflows) {
  test(`${workflow.name} is safe to run in public`, () => {
    assert.deepEqual(problems(workflow), []);
  });
}

for (const kept of ["fork-baseline.yml", "fork-check.yml"]) {
  test(`${kept} fails when a part leaves no record`, () => {
    const { text } = workflows.find(({ name }) => name === kept);
    assert.match(text, /path: record-\*\.json\n(?: +#.*\n)* +if-no-files-found: error\n/);
  });
}

/** Runs the step that publishes a candidate, with a `git` and a `gh` that only write down what they are told. */
function publish(t, { isBuilt, pullRequest = "", isRecorded = false, checks = 0 }) {
  const { text } = workflows.find(({ name }) => name === "fork-sync.yml");
  const [, step] = /Push it, open[^]*?run: \|\n((?: {10}.*\n)+)/.exec(text);
  const folder = scratch(t);
  const log = path.join(folder, "calls");
  const fake = (name, body) =>
    fs.writeFileSync(
      path.join(folder, name),
      `#!/bin/sh\necho "${name} $1 $2" >> "${log}"\n${body}\n`,
      {
        mode: 0o755,
      },
    );
  fake("git", `[ "$1" != cat-file ] || exit ${isRecorded ? 0 : 1}`);
  fake(
    "gh",
    `[ "$1 $2" != "pr list" ] || echo "${pullRequest}"\n[ "$1 $2" != "run list" ] || echo ${checks}`,
  );
  if (isBuilt) fs.writeFileSync(path.join(folder, "sync.log"), "built\n");
  const env = { PATH: `${folder}:/usr/bin:/bin`, RUNNER_TEMP: folder, TAG: "v1.2.3" };
  const { status, stderr } = spawnSync("bash", ["-e", "-c", step], { env, encoding: "utf8" });
  assert.equal(status, 0, stderr);
  return fs.readFileSync(log, "utf8").trim().split("\n");
}
const PUSH = "git push --atomic";
const LOOK = ["gh pr list", "git cat-file -e"];

test("a new candidate is pushed, proposed and recorded; the next run adds only what is missing", (t) => {
  const all = [PUSH, "gh pr list", "gh pr create", "git cat-file -e", "gh workflow run"];
  assert.deepEqual(publish(t, { isBuilt: true }), all);
  assert.deepEqual(publish(t, { isBuilt: false }), all.slice(1));
  assert.deepEqual(publish(t, { pullRequest: "OPEN" }), [...LOOK, "gh workflow run"]);
  const recorded = [...LOOK, "git rev-parse origin/candidate/v1.2.3", "gh run list"];
  const kept = { pullRequest: "OPEN", isRecorded: true };
  assert.deepEqual(publish(t, { ...kept, checks: 1 }), recorded);
  assert.deepEqual(publish(t, { ...kept, checks: 0 }), [...recorded, "gh workflow run"]);
  assert.deepEqual(publish(t, { pullRequest: "CLOSED" }), ["gh pr list"]);
});

test("an unsafe workflow is caught", () => {
  const text =
    "on: pull_request_target\npermissions: write-all\n  contents: write\n" +
    "uses: actions/checkout@v6\nrun: echo ${{ github.head_ref }} ${{ secrets.KEY }}\n";
  assert.equal(problems({ name: "ci.yml", text }).length, 7);
});
