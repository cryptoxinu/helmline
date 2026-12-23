// The `./fk` command line. Each command prints what it did and exits non-zero when it failed.
import * as fs from "node:fs";
import * as path from "node:path";
import { parseArgs } from "node:util";
import { formatHits, gate } from "./gate/index.mjs";
import { readCommit, readWorktree } from "./gate/sources.mjs";
import { runIsolated } from "./run.mjs";
import { loadFormatter, loadLinter, setup } from "./toolchain.mjs";
import { transform } from "./transform/index.mjs";

const REPO = path.resolve(import.meta.dirname, "../..");
const FORK = path.join(REPO, "fork");
const MIN_NODE_MAJOR = 24;

const COMMANDS = {
  setup: {
    help: "install the pinned formatter and linter",
    run() {
      console.log(setup(FORK));
      return 0;
    },
  },

  transform: {
    help: "--root <folder> [--report <file>]   apply fork/rules to an upstream tree, in place",
    async run(argv) {
      const options = { root: { type: "string" }, report: { type: "string" } };
      const { values } = parseArgs({ args: argv, options });
      if (!values.root) throw new Error("transform needs --root <folder>");
      const report = await transform({
        root: values.root,
        forkDir: FORK,
        formatter: loadFormatter(FORK),
      });
      if (values.report) fs.writeFileSync(values.report, JSON.stringify(report, null, 2));
      for (const notice of report.notices) console.log("note", notice);
      for (const failure of report.failures) console.error("FAIL", failure);
      console.log(
        `transform: ${report.changed.size} files changed, ${report.failures.length} failures`,
      );
      return report.ok ? 0 : 1;
    },
  },

  gate: {
    help: "[--commit <rev>]   vendor and architecture rules over the final tree",
    run(argv) {
      const { values } = parseArgs({ args: argv, options: { commit: { type: "string" } } });
      const files = values.commit ? readCommit(REPO, values.commit) : readWorktree(REPO);
      const { hits, unusedAllowances } = gate(files, { forkDir: FORK, linter: loadLinter(FORK) });
      for (const line of formatHits(hits)) console.error(line);
      if (values.commit && unusedAllowances.length > 0) {
        console.log(`note: vendor.json allows text that is gone: ${unusedAllowances.join("; ")}`);
      }
      console.log(`gate: ${hits.length} hits in ${files.length} files`);
      return hits.length === 0 ? 0 : 1;
    },
  },

  run: {
    help: "[NAME=value ...] <command>   run with a temporary home and a scrubbed environment",
    run(argv) {
      const { defaultPort } = JSON.parse(fs.readFileSync(path.join(FORK, "identity.json"), "utf8"));
      return runIsolated({ argv, port: defaultPort });
    },
  },
};

const usage = () =>
  Object.entries(COMMANDS)
    .map(([name, command]) => `  ./fk ${name} ${command.help}`)
    .join("\n");

async function main([name, ...argv]) {
  if (Number.parseInt(process.versions.node, 10) < MIN_NODE_MAJOR) {
    throw new Error(`./fk needs Node ${MIN_NODE_MAJOR} or newer; set FK_NODE to its path`);
  }
  const command = Object.hasOwn(COMMANDS, name ?? "") ? COMMANDS[name] : undefined;
  if (!command) {
    console.error(usage());
    return 2;
  }
  return command.run(argv);
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`fk: ${error.message}`);
  process.exitCode = 1;
}
