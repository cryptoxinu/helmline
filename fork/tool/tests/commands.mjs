// `./fk tests` and `./fk compare-baseline`.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { parseArgs } from "node:util";
import { parsePin, PIN_FILE } from "../git/pin.mjs";
import { compare } from "./compare.mjs";
import { runTests } from "./run.mjs";

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const REPORTS = "fork/reports";

const total = (files, count) => Object.values(files).reduce((sum, file) => sum + count(file), 0);

/** One line per test file, so that a later change shows as one line. */
function formatRecord({ commit, files }) {
  const lines = Object.entries(files).map(([file, { ran, skipped, failed }]) => {
    const value = {
      ran,
      ...(skipped > 0 && { skipped }),
      ...(failed.length > 0 && { failed }),
    };
    return `    ${JSON.stringify(file)}: ${JSON.stringify(value)}`;
  });
  return `{\n  "commit": ${JSON.stringify(commit)},\n  "files": {\n${lines.join(",\n")}\n  }\n}\n`;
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
  const files = await runTests({ root, port, cli, only: values.suite, say: console.log });
  const commit = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  if (values.record) fs.writeFileSync(values.record, formatRecord({ commit, files }));
  const failed = total(files, (file) => file.failed.length);
  for (const [file, { failed: names }] of Object.entries(files)) {
    for (const name of names) console.log(`FAIL ${file}  ${name}`);
  }
  console.log(`tests: ${total(files, (file) => file.ran)} ran, ${failed} failed`);
  return failed === 0 ? 0 : 1;
}

export const compareHelp = "<our record>   our test record beside upstream's at the pin";

export function compareBaseline([record], { repo }) {
  if (!record) throw new Error("compare-baseline needs the record that `./fk tests` wrote");
  const { tag } = parsePin(fs.readFileSync(path.join(repo, PIN_FILE), "utf8"));
  const baseline = readJson(path.join(repo, REPORTS, `baseline-${tag}.json`));
  const { differences: expected } = readJson(
    path.join(repo, "fork/rules/expected-differences.json"),
  );
  const { unexplained, unused } = compare(baseline.files, readJson(record).files, expected);
  for (const { kind, file, test, count } of unexplained) {
    console.log(`${kind} ${file}  ${test ?? `${count} tests fewer than upstream`}`);
  }
  for (const { file } of unused) console.log(`note: an expected difference is gone: ${file}`);
  console.log(`compare: ${unexplained.length} unexplained differences`);
  return unexplained.length === 0 ? 0 : 1;
}
