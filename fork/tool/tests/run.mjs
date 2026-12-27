// Runs a tree's test suites side by side and records what ran and what failed.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { runIsolated } from "../run.mjs";
import { describeEnd } from "./ending.mjs";
import { commandOf, SUITES } from "./suites.mjs";

const AT_ONCE = 8;

/** `{ [file]: { ran, skipped, failed: [names] } }` from one JSON report of the test runner. */
export function readReport(text, root) {
  const files = {};
  for (const { name, status, assertionResults } of JSON.parse(text).testResults) {
    const of = (...states) => assertionResults.filter((test) => states.includes(test.status));
    const failed = of("failed").map((test) => test.fullName);
    // A file that cannot be loaded has no tests to blame.
    if (status === "failed" && failed.length === 0) failed.push("(the file itself)");
    files[path.relative(root, name)] = {
      ran: of("passed", "failed").length,
      skipped: assertionResults.length - of("passed", "failed").length,
      failed,
    };
  }
  return files;
}

/** @returns `{ files, ended }`, where `ended` says what went wrong besides failed tests */
async function runSuite(suite, { root, port, cli, scratch, id = suite.name, files, say }) {
  const output = path.join(scratch, `${id}.json`);
  const log = path.join(scratch, `${id}.log`);
  const vp = path.join(root, "node_modules/vite-plus/bin/vp");
  const code = await runIsolated({
    argv: commandOf(suite, { vp, output, files }),
    cwd: path.join(root, suite.cwd),
    port,
    cli,
    log,
  });
  const text = fs.readFileSync(log, "utf8");
  if (!fs.existsSync(output))
    throw new Error(`${suite.name} did not finish:\n${text.slice(-2000)}`);
  const result = readReport(fs.readFileSync(output, "utf8"), root);
  const ended = describeEnd(code, result, text);
  if (ended) say(`${id} ${ended}:\n${text.slice(-2000)}`);
  return { files: result, ended };
}

/** Runs `job` over the items, a few at a time. */
async function pool(items, job) {
  const queue = [...items];
  const work = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await job(item);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
}

/**
 * A test that fails while everything else is running may only have been starved, so files with a
 * failure run once more on a quiet machine. The second answer counts.
 * @returns `{ files, ended }`, where `ended` has the suites that ended badly twice, and how
 */
export async function runTests({ root, port, cli, only, say = () => {} }) {
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "fork-tests-"));
  const options = { root, port, cli, scratch, say };
  const files = {};
  const ended = {};
  const again = new Map();
  try {
    const suites = SUITES.filter((suite) => !only || only.includes(suite.name));
    await pool(suites, async (suite) => {
      const started = performance.now();
      const result = await runSuite(suite, options);
      Object.assign(files, result.files);
      const failed = Object.keys(result.files).filter((file) => files[file].failed.length > 0);
      if (failed.length > 0 || result.ended) again.set(suite, { failed, whole: result.ended });
      const seconds = Math.round((performance.now() - started) / 1000);
      say(
        `${suite.name}: ${Object.keys(result.files).length} files, ${failed.length} failed, ${seconds} s`,
      );
    });
    // Nothing says which file an error outside the tests came from, so then the whole suite runs again.
    for (const [suite, { failed, whole }] of again) {
      const relative = whole ? [] : failed.map((file) => path.relative(suite.cwd, file));
      const second = await runSuite(suite, {
        ...options,
        id: `${suite.name}-again`,
        files: relative,
      });
      Object.assign(files, second.files);
      if (second.ended) ended[suite.name] = second.ended;
      const still = failed.filter((file) => files[file]?.failed.length > 0);
      say(`${suite.name} again: ${still.length} of ${failed.length} files still fail`);
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  const sorted = Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1));
  return { files: Object.fromEntries(sorted), ended };
}
