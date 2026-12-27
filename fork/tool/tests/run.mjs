// Runs a tree's test suites side by side and records what ran and what failed.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { runIsolated } from "../run.mjs";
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

/**
 * Why a suite that ended with an error still looks fine, or undefined. An error outside every test, such as a
 * promise nobody waited for, is in the exit code alone.
 */
export const hiddenError = (code, files) =>
  code !== 0 && Object.values(files).every(({ failed }) => failed.length === 0)
    ? `ended with ${code} although no test failed`
    : undefined;

async function runSuite(suite, { root, port, cli, scratch, files, say }) {
  const id = files ? `${suite.name}-again` : suite.name;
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
  if (!fs.existsSync(output)) {
    const end = fs.readFileSync(log, "utf8").slice(-2000);
    throw new Error(`${suite.name} did not finish:\n${end}`);
  }
  const result = readReport(fs.readFileSync(output, "utf8"), root);
  const hidden = hiddenError(code, result);
  if (hidden) say(`note: ${id} ${hidden}:\n${fs.readFileSync(log, "utf8").slice(-2000)}`);
  return result;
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
 */
export async function runTests({ root, port, cli, only, say = () => {} }) {
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "fork-tests-"));
  const options = { root, port, cli, scratch, say };
  const files = {};
  const again = new Map();
  try {
    const suites = SUITES.filter((suite) => !only || only.includes(suite.name));
    await pool(suites, async (suite) => {
      const started = performance.now();
      const result = await runSuite(suite, options);
      Object.assign(files, result);
      const failed = Object.keys(result).filter((file) => result[file].failed.length > 0);
      if (failed.length > 0) again.set(suite, failed);
      const seconds = Math.round((performance.now() - started) / 1000);
      say(
        `${suite.name}: ${Object.keys(result).length} files, ${failed.length} failed, ${seconds} s`,
      );
    });
    for (const [suite, failed] of again) {
      const relative = failed.map((file) => path.relative(suite.cwd, file));
      Object.assign(files, await runSuite(suite, { ...options, files: relative }));
      const still = failed.filter((file) => files[file].failed.length > 0);
      say(`${suite.name} again: ${still.length} of ${failed.length} files still fail`);
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
}
