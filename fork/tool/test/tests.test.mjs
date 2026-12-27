import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { formatRecord } from "../tests/commands.mjs";
import { compare, mergeRecords } from "../tests/compare.mjs";
import { describeEnd } from "../tests/ending.mjs";
import { readReport } from "../tests/run.mjs";
import { commandOf, SUITES } from "../tests/suites.mjs";

const ran = (count, ...failed) => ({ ran: count, failed });

test("a failure that upstream has too is no difference, a new one is", () => {
  const baseline = { "a.test.ts": ran(3, "one"), "b.test.ts": ran(2) };
  const ours = { "a.test.ts": ran(3, "one", "two"), "b.test.ts": ran(2) };
  assert.deepEqual(compare(baseline, ours, []).unexplained, [
    { kind: "failed", file: "a.test.ts", test: "two" },
  ]);
});

test("a test that no longer runs is a difference, an added one is not", () => {
  const baseline = { "a.test.ts": ran(3), "gone.test.ts": ran(2) };
  const ours = { "a.test.ts": ran(2), "ours.test.ts": ran(9) };
  assert.deepEqual(compare(baseline, ours, []).unexplained, [
    { kind: "missing", file: "a.test.ts", count: 1 },
    { kind: "missing", file: "gone.test.ts", count: 2 },
  ]);
});

test("an expected difference covers exactly what it names, and is reported once it is gone", () => {
  const gone = { kind: "missing", file: "gone.test.ts", count: 2, why: "left out" };
  const old = { kind: "failed", file: "a.test.ts", test: "one", why: "fixed since" };
  const { unexplained, unused } = compare({ "gone.test.ts": ran(3) }, {}, [gone, old]);
  assert.deepEqual(unexplained, [{ kind: "missing", file: "gone.test.ts", count: 3 }]);
  assert.deepEqual(unused, [gone, old]);
});

test("an expected difference for a folder covers everything below it", () => {
  const folder = { kind: "missing", file: "infra/", why: "left out" };
  const baseline = { "infra/a.test.ts": ran(3), "infrared.test.ts": ran(1) };
  const { unexplained, unused } = compare(baseline, {}, [folder]);
  assert.deepEqual(unexplained, [{ kind: "missing", file: "infrared.test.ts", count: 1 }]);
  assert.deepEqual(unused, []);
});

test("only a run whose failed tests explain its exit has ended as it should", () => {
  const fine = { "a.test.ts": ran(3) };
  const failing = { "a.test.ts": ran(3), "b.test.ts": ran(2, "one") };
  const log = (reason, ...errors) => `noise\n@run-end ${JSON.stringify({ reason, errors })}\n`;
  assert.equal(describeEnd(0, fine, log("passed")), undefined);
  assert.equal(describeEnd(1, failing, log("failed")), undefined);
  assert.match(describeEnd(1, fine, log("failed")), /with 1 although no test failed/);
  assert.match(describeEnd(1, failing, log("failed", "boom")), /outside every test: boom/);
  assert.match(describeEnd(139, failing, log("failed")), /with 139/);
  assert.match(describeEnd(1, failing, log("interrupted")), /interrupted/);
  assert.match(describeEnd(1, failing, "killed\n"), /before its tests were done/);
});

test("a run that ended badly is never compared, whatever upstream's did", () => {
  const files = { "a.test.ts": ran(3, "one") };
  const record = { commit: "a", platform: "linux", suites: ["root"], files };
  const ended = { root: "ended with 139" };
  assert.throws(() => mergeRecords([{ ...record, ended }], ["root"]), /root ended with 139/);
  assert.ok(mergeRecords([{ ...record, ended: {} }], ["root"]));
  assert.match(formatRecord({ ...record, ended }), /"ended": \{"root":"ended with 139"\}/);
});

test("the test runner loads our reporter, which tells of an error outside every test", async (t) => {
  const reporter = commandOf(SUITES.at(-1), { vp: "vp", output: "o.json" })
    .find((arg) => arg.endsWith("ending.mjs"))
    .replace("--reporter=", "");
  assert.ok(path.isAbsolute(reporter));
  const said = [];
  t.mock.method(console, "log", (line) => said.push(line));
  const { default: Reporter } = await import(reporter);
  new Reporter().onTestRunEnd([], [{ message: "leaked\nmore" }], "failed");
  const ended = describeEnd(1, { "a.test.ts": ran(2, "fails") }, said.join("\n"));
  assert.equal(ended, "had an error outside every test: leaked");
});

test("a report is read per file, and a file that cannot load counts as a failure", () => {
  const testResults = [
    {
      name: "/tree/apps/web/a.test.ts",
      status: "failed",
      assertionResults: [
        { fullName: "a works", status: "passed" },
        { fullName: "a breaks", status: "failed" },
        { fullName: "a waits", status: "pending" },
      ],
    },
    { name: "/tree/b.test.ts", status: "failed", assertionResults: [] },
  ];
  assert.deepEqual(readReport(JSON.stringify({ testResults }), "/tree"), {
    [path.join("apps", "web", "a.test.ts")]: { ran: 2, skipped: 1, failed: ["a breaks"] },
    "b.test.ts": { ran: 0, skipped: 0, failed: ["(the file itself)"] },
  });
});

test("files that run again are not split into parts", () => {
  const server = SUITES.find((suite) => suite.args.includes("--shard"));
  const whole = commandOf(server, { vp: "vp", output: "o.json" });
  const again = commandOf(server, { vp: "vp", output: "o.json", files: ["src/a.test.ts"] });
  assert.ok(whole.includes("--shard"));
  assert.ok(!again.some((arg) => arg === "--shard" || /^\d+\/\d+$/.test(arg)));
  assert.equal(again.at(-1), "src/a.test.ts");
});

test("records of one run on several machines are joined, and others refused", () => {
  const record = (file, commit = "a", platform = "linux") => ({
    commit,
    platform,
    files: { [file]: ran(1) },
  });
  const joined = mergeRecords([record("a.test.ts"), record("b.test.ts")], []);
  assert.deepEqual(Object.keys(joined.files), ["a.test.ts", "b.test.ts"]);
  assert.equal(joined.platform, "linux");
  assert.throws(() => mergeRecords([record("a"), record("b", "other")], []), /different commits/);
  assert.throws(() => mergeRecords([record("a"), record("b", "a", "darwin")], []), /or systems/);
  assert.throws(() => mergeRecords([record("a"), record("a")], []), /two records hold a/);
});

test("a suite that left no record is an error, not a suite without failures", () => {
  const record = (suite) => ({ commit: "a", platform: "linux", suites: [suite], files: {} });
  const all = ["web-unit", "root"];
  assert.throws(() => mergeRecords([record("root")], all), /no record of these suites: web-unit/);
  assert.ok(mergeRecords([record("root"), record("web-unit")], all));
});

test("a record that was read back is written as it was", () => {
  const written = formatRecord({
    commit: "c",
    platform: "linux",
    files: {
      "a.test.ts": { ran: 2, skipped: 0, failed: [] },
      "b.test.ts": { ran: 1, failed: ["x"] },
    },
  });
  assert.equal(formatRecord(JSON.parse(written)), written);
});

test("upstream's records are written as the format check wants them", () => {
  const folder = path.resolve(import.meta.dirname, "../../reports");
  const records = fs.readdirSync(folder).filter((name) => name.startsWith("baseline-"));
  assert.ok(records.length > 0);
  for (const name of records) {
    const text = fs.readFileSync(path.join(folder, name), "utf8");
    assert.equal(formatRecord(JSON.parse(text)), text, name);
  }
});
