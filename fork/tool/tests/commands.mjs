// `./fk tests` and `./fk compare-baseline`.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { parseArgs } from "node:util";
import { parsePin, PIN_FILE } from "../git/pin.mjs";
import { compare, mergeRecords } from "./compare.mjs";
import { runTests } from "./run.mjs";
import { SUITES } from "./suites.mjs";

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const REPORTS = "fork/reports";

const total = (files, count) => Object.values(files).reduce((sum, file) => sum + count(file), 0);

const WIDTH = 100;

/** One test file, on one line when it fits, as the formatter that checks this repository writes it. */
function formatFile(file, { ran, skipped = 0, failed = [] }) {
  const name = JSON.stringify(file);
  const parts = [`"ran": ${ran}`];
  if (skipped > 0) parts.push(`"skipped": ${skipped}`);
  const names = failed.map((test) => JSON.stringify(test));
  const flat = `"failed": [${names.join(", ")}]`;
  const line = `    ${name}: { ${[...parts, ...(names.length > 0 ? [flat] : [])].join(", ")} }`;
  // The comma behind it counts too.
  if (line.length < WIDTH) return line;
  const list = `"failed": [\n        ${names.join(",\n        ")}\n      ]`;
  if (names.length > 0) parts.push(flat.length + 6 <= WIDTH ? flat : list);
  return `    ${name}: {\n      ${parts.join(",\n      ")}\n    }`;
}

/** One line for most test files, so that a later change shows as one line. What is zero is left out. */
export function formatRecord({ commit, platform, suites, ended = {}, files }) {
  const lines = Object.entries(files).map(([file, result]) => formatFile(file, result));
  const ran = suites ? `  "suites": ${JSON.stringify(suites)},\n` : "";
  const bad = Object.keys(ended).length > 0 ? `  "ended": ${JSON.stringify(ended)},\n` : "";
  return `{\n  "commit": ${JSON.stringify(commit)},\n  "platform": ${JSON.stringify(platform)},\n${ran}${bad}  "files": {\n${lines.join(",\n")}\n  }\n}\n`;
}

export const testsHelp =
  "[--root <folder>] [--suite <name> ...] [--record <file>]   every test suite, recorded";

export async function tests(argv, { repo, identity }) {
  const { values } = parseArgs({
    args: argv,
    options: {
      root: { type: "string", default: repo },
      suite: { type: "string", multiple: true },
      record: { type: "string" },
    },
  });
  const root = fs.realpathSync(values.root);
  const { defaultPort: port, cli } = identity;
  const { files, ended } = await runTests({
    root,
    port,
    cli,
    only: values.suite,
    say: console.log,
  });
  const commit = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const { platform } = process;
  const suites = values.suite ?? SUITES.map(({ name }) => name);
  const record = { commit, platform, suites, ended, files };
  if (values.record) fs.writeFileSync(values.record, formatRecord(record));
  const failed = total(files, (file) => file.failed.length);
  for (const [file, { failed: names }] of Object.entries(files)) {
    for (const name of names) console.log(`FAIL ${file}  ${name}`);
  }
  for (const parts of Object.entries(ended)) console.log(`FAIL ${parts.join(" ")}`);
  console.log(`tests: ${total(files, (file) => file.ran)} ran, ${failed} failed`);
  return failed === 0 && Object.keys(ended).length === 0 ? 0 : 1;
}

/** Upstream's record for one system; some of its tests only fail, or only run, on one of them. */
const baselineFile = (repo, platform) => {
  const { tag } = parsePin(fs.readFileSync(path.join(repo, PIN_FILE), "utf8"));
  return path.join(repo, REPORTS, `baseline-${tag}.${platform}.json`);
};

function readRecords(records) {
  if (records.length === 0) throw new Error("name the records that `./fk tests` wrote");
  return mergeRecords(
    records.map(readJson),
    SUITES.map(({ name }) => name),
  );
}

export const compareHelp = "<our record> [...]   our test records beside upstream's at the pin";

export function compareBaseline(records, { repo }) {
  const ours = readRecords(records);
  const baseline = readJson(baselineFile(repo, ours.platform));
  const { differences: expected } = readJson(
    path.join(repo, "fork/rules/expected-differences.json"),
  );
  const { unexplained, unused } = compare(baseline.files, ours.files, expected);
  for (const { kind, file, test, count } of unexplained) {
    console.log(`${kind} ${file}  ${test ?? `${count} tests fewer than upstream`}`);
  }
  for (const { file } of unused) console.log(`note: an expected difference is gone: ${file}`);
  console.log(`compare: ${unexplained.length} unexplained differences`);
  return unexplained.length === 0 ? 0 : 1;
}

export const saveBaselineHelp = "<upstream record> [...]   keep upstream's own test record";

export function saveBaseline(records, { repo }) {
  const merged = readRecords(records);
  const { commit } = parsePin(fs.readFileSync(path.join(repo, PIN_FILE), "utf8"));
  if (merged.commit !== commit) throw new Error(`the records are of ${merged.commit}, not the pin`);
  const file = baselineFile(repo, merged.platform);
  fs.writeFileSync(file, formatRecord(merged));
  console.log(`${path.relative(repo, file)}: ${Object.keys(merged.files).length} test files`);
  return 0;
}
