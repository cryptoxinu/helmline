import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { editsByFile } from "../../rules/index.mjs";
import { namesFrom } from "../../rules/names.mjs";
import { commitsBetween, nearOurs, report } from "../ahead.mjs";
import * as candidate from "../git/candidate.mjs";
import { take, takenIn } from "../git/take.mjs";
import { countHooks } from "../gate/hooks.mjs";
import { FORK, writeFiles } from "./fixture.mjs";
import { accepted, commitAll, HOOK, SERVER, serverSource } from "./repositories.mjs";

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(FORK, file), "utf8"));
const features = readJson("features.json");
/** Folders that hold the seams of all features, not a feature. */
const SEAMS = new Set(["adapters"]);

test("every feature of ours says why it exists and when it goes", () => {
  for (const feature of features) {
    for (const key of ["does", "because", "dropWhen", "words"]) {
      assert.ok(feature[key]?.trim(), `${feature.name}: ${key} is missing`);
    }
    assert.ok(feature.watch.length > 0, `${feature.name} watches nothing`);
    assert.doesNotThrow(() => new RegExp(feature.words), feature.name);
  }
});

test("no folder and no rule file for a feature is outside the register, and nothing gone is in it", () => {
  const roots = ["apps/server", "apps/web", "apps/mobile", "packages/provider-core"];
  const folders = roots.flatMap((root) =>
    fs
      .readdirSync(path.join(FORK, "..", root, "src/fork"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !SEAMS.has(entry.name))
      .map(({ name }) => name),
  );
  const { kinds } = readJson("gates/budget.json").hooks;
  const rules = countHooks(editsByFile(namesFrom(readJson("identity.json"))), kinds)
    .filter(({ kind }) => kind === "features")
    .map((count) => count.rules);
  const listed = (key) => [...new Set(features.flatMap((feature) => feature[key]))].toSorted();
  assert.deepEqual(listed("folders"), [...new Set(folders)].toSorted());
  assert.deepEqual(listed("rules"), rules.toSorted());
});

test("a change upstream is held against the features it comes near", async (t) => {
  const { upstream } = await accepted(t);
  const from = upstream.git.commitOf("HEAD");
  const commit = (subject, files) => {
    writeFiles(upstream.folder, files);
    commitAll(upstream.folder, subject);
  };
  commit("fix(server): threads no longer hang in starting (#12)", { "a/other.ts": "1\n" });
  commit("perf: faster", { [SERVER]: serverSource({ bottom: "export const end = 2;" }) });
  commit("test: starting", { "a/other.test.ts": "1\n" });
  const to = upstream.git.commitOf("HEAD");
  const commits = commitsBetween(upstream.git, from, to);
  const feature = (name, watch, words) => ({ name, does: "d", dropWhen: "w", watch, words });
  const near = nearOurs(
    [feature("Starts", ["a/gone.ts"], "starting"), feature("Hook", [SERVER], "nothing")],
    { commits, files: [...upstream.git.entries(to).keys()] },
  );
  assert.deepEqual(
    near.map(({ name, commits: found, gone }) => [name, found.map((c) => c.subject), gone]),
    [
      ["Starts", ["fix(server): threads no longer hang in starting"], ["a/gone.ts"]],
      ["Hook", ["perf: faster"], []],
    ],
  );
  const text = report({ from: "v1", to, commits, near, stops: [], arrived: ["fix-1"] });
  assert.match(text, /^3 changes upstream since v1/);
  assert.match(text, /Our rules and patches fit[^]*have arrived;[^:]*: fix-1\./);
});

test("an unreleased commit is tried without leaving a trace, and every misfit is named", async (t) => {
  const { fork, upstream } = await accepted(t);
  fork.write({ [SERVER]: serverSource({ top: `${HOOK}\nexport const top = 1;` }) });
  candidate.capture(fork.git);
  const refs = () => fork.git.text(["for-each-ref", "--format=%(refname) %(objectname)"]);
  const before = refs();
  const tryOn = (commit) => candidate.fit(fork.git, { upstream: upstream.git, commit });
  assert.deepEqual(await tryOn(upstream.git.commitOf("HEAD")), { stops: [], arrived: [] });
  upstream.release("next", {
    [SERVER]: serverSource({ top: "export const first = 1;" }),
    "apps/web/src/telemetry.ts": "export const other = 1;\n",
  });
  const { stops } = await tryOn(upstream.git.commitOf("HEAD"));
  assert.match(stops.join("\n"), /\[telemetry\][^]*server\.ts: our edit and upstream's change/);
  assert.equal(refs(), before);
});

test("a fix taken early is in the base until a release holds it, and then steps aside", async (t) => {
  const { fork, upstream } = await accepted(t);
  const old = upstream.git.commitOf("HEAD");
  const fixed = "export const other = 2;\n";
  writeFiles(upstream.folder, { "a/fix.ts": fixed, "b/unused.ts": "1\n" });
  const hash = commitAll(upstream.folder, "fix: something");
  const { file, text } = take(upstream.git, { hash, taken: [], without: ["b/"] });
  assert.equal(file, `fork/taken/01-${hash.slice(0, 11)}.patch`);
  fork.write({ [file]: text });
  const { candidate: made } = await candidate.rebase(fork.git, { upstream: upstream.git });
  const files = fork.git.entries(made);
  assert.equal(fork.git.blob(files.get("a/fix.ts").id).toString(), fixed);
  assert.equal(files.has("b/unused.ts"), false);
  const tryOn = (commit) => candidate.fit(fork.git, { upstream: upstream.git, commit });
  assert.deepEqual(await tryOn(hash), { stops: [], arrived: [hash.slice(0, 11)] });
  assert.deepEqual((await tryOn(old)).arrived, []);
  fork.write({ [file]: text.toString().replace("new file", "old file") });
  assert.match((await tryOn(old)).stops[0], /^\[taken 01-/);
  const taken = takenIn(fork.git.entries(fork.git.snapshot({ staged: false })));
  assert.throws(() => take(upstream.git, { hash, taken }), /already taken/);
});

test("an error of one line is a misfit too, not silence", async (t) => {
  const { fork, upstream, first } = await accepted(t);
  fork.run("update-ref", `refs/tags/base/${first.pin.digest.slice(0, 16)}`, "refs/heads/main");
  const commit = upstream.git.commitOf("HEAD");
  const { stops } = await candidate.fit(fork.git, { upstream: upstream.git, commit });
  assert.match(stops.join("\n"), /is not the commit in fork\/UPSTREAM/);
});
