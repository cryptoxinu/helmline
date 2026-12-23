// Function length, measured by the pinned linter, which has a real parser.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const RULE = "max-lines-per-function";

export function checkFunctions(sources, max, linter) {
  if (sources.length === 0) return [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-lint-"));
  try {
    for (const source of sources) {
      const target = path.join(dir, source.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, source.text);
    }
    const config = {
      categories: { correctness: "off" },
      rules: { [`eslint/${RULE}`]: ["error", { max, IIFEs: true }] },
    };
    fs.writeFileSync(path.join(dir, "lint.json"), JSON.stringify(config));
    const [command, ...args] = linter;
    const options = ["-c", "lint.json", "--no-ignore", "--format", "json", "."];
    const run = spawnSync(command, [...args, ...options], {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 1 << 28,
    });
    if (run.error || !run.stdout.trim().startsWith("{")) {
      throw new Error(`the linter failed: ${run.error?.message ?? (run.stderr || run.stdout)}`);
    }
    return JSON.parse(run.stdout).diagnostics.map(toProblem);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function toProblem(diagnostic) {
  const tooLong = diagnostic.code?.includes(RULE);
  return {
    rule: tooLong ? "function-size" : "unreadable",
    file: diagnostic.filename.replace(/^\.\//, ""),
    line: diagnostic.labels?.[0]?.span?.line ?? 0,
    text: diagnostic.message,
  };
}
