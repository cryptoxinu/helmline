// The `./fk` command line. Each command prints what it did and exits non-zero when it failed.
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { install, regenerate } from "./derived.mjs";
import { egress } from "./egress/index.mjs";
import { checkHooks, strictest } from "./gate/hooks.mjs";
import { formatHits, gate } from "./gate/index.mjs";
import { readCommit, readWorktree } from "./gate/sources.mjs";
import { withFork } from "./git/base.mjs";
import * as candidate from "./git/candidate.mjs";
import { Git } from "./git/git.mjs";
import { promote } from "./git/promote.mjs";
import { verifyTree } from "./git/verify.mjs";
import { ios } from "./ios.mjs";
import { mac } from "./mac.mjs";
import { latest, LIST } from "./models.mjs";
import * as pii from "./pii.mjs";
import { collect, digest } from "./radar.mjs";
import { testflight } from "./testflight/index.mjs";
import { runIsolated } from "./run.mjs";
import * as testing from "./tests/commands.mjs";
import { loadFormatter, loadLinter, setup } from "./toolchain.mjs";
import { transform } from "./transform/index.mjs";
import { loadClassifier } from "./transform/paths.mjs";
import { updates } from "./updates.mjs";

const REPO = path.resolve(import.meta.dirname, "../..");
const FORK = path.join(REPO, "fork");
const MIN_NODE_MAJOR = 24;

const git = new Git(REPO);

/** The read-only clone of upstream, which lives outside this repository. */
function upstreamFrom(folder = process.env.FK_UPSTREAM) {
  if (!folder)
    throw new Error("say where the upstream clone is: --upstream <folder> or FK_UPSTREAM");
  return new Git(path.resolve(folder));
}

function parse(args, names, flags = []) {
  const options = Object.fromEntries([
    ...names.map((name) => [name, { type: "string" }]),
    ...flags.map((name) => [name, { type: "boolean" }]),
  ]);
  return parseArgs({ args, options, allowPositionals: true });
}

const readFork = (file) => JSON.parse(fs.readFileSync(path.join(FORK, file), "utf8"));
const readIdentity = () => readFork("identity.json");

/** @param tree the commit or tree that is judged, by its own rules and at most the ceiling of this folder */
const hooks = (tree) =>
  withFork(git, tree, async (forkDir) => {
    const load = (file) => import(pathToFileURL(path.join(forkDir, file)).href);
    const read = (file) => JSON.parse(fs.readFileSync(path.join(forkDir, file), "utf8"));
    const { editsByFile } = await load("rules/index.mjs");
    const { namesFrom } = await load("rules/names.mjs");
    const names = namesFrom(read("identity.json"));
    const budget = strictest(read("gates/budget.json").hooks, readFork("gates/budget.json").hooks);
    return checkHooks(editsByFile(names), budget);
  });

const gateHits = (files) => gate(files, { forkDir: FORK, linter: loadLinter(FORK) });

/** The gate hits of a commit or tree, and those of its rules. */
async function commitHits(tree) {
  const over = await hooks(tree);
  return formatHits([...gateHits(readCommit(REPO, tree)).hits, ...over.hits]);
}

function printCandidate({ name, candidate: commit, pin, report }) {
  for (const notice of report.notices) console.log("note", notice);
  console.log(`base      ${pin.base} (${pin.tag}, ${report.changed.size} files changed by rules)`);
  console.log(`candidate ${name} ${commit}`);
  return 0;
}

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

  verify: {
    help: "[--staged | --commit <rev>]   the tree is base + patches + our own paths, within budget",
    async run(argv) {
      const { values } = parse(argv, ["commit"], ["staged"]);
      const tree = values.commit
        ? git.commitOf(values.commit)
        : git.snapshot({ staged: Boolean(values.staged) });
      if (!tree) throw new Error(`no commit called ${values.commit}`);
      const { problems, pin, classes, patched } = verifyTree(git, tree);
      const hits = await commitHits(tree);
      for (const line of [...problems.map((p) => p.join(": ")), ...hits]) console.error(line);
      console.log(
        pin ? `pin:     ${pin.tag} ${pin.commit}\nbase:    ${pin.base}` : "pin:     none yet",
      );
      console.log(
        `classes: ${Object.entries(classes)
          .map((c) => c.join(" "))
          .join(", ")}`,
      );
      if (patched) console.log(`patches: ${patched.files} files, ${patched.lines} lines`);
      console.log(`verify:  ${problems.length} problems, ${hits.length} gate hits`);
      return problems.length + hits.length === 0 ? 0 : 1;
    },
  },

  capture: {
    help: "write one patch per upstream file edited in place",
    run() {
      const changed = candidate.capture(git);
      for (const file of changed) console.log(file);
      console.log(`capture: ${changed.length} patches changed`);
      return 0;
    },
  },

  sync: {
    help: "<tag> <sha> [--onto <rev>] [--replace] [--upstream <folder>]   candidate for a release",
    async run(argv) {
      const { values, positionals } = parse(argv, ["onto", "upstream"], ["replace"]);
      const [tag, commit] = positionals;
      if (!commit) throw new Error("sync needs a tag and the commit it must point to");
      const upstream = upstreamFrom(values.upstream);
      const { onto, replace } = values;
      return printCandidate(await candidate.sync(git, { upstream, tag, commit, onto, replace }));
    },
  },

  rebase: {
    help: "[--replace] [--upstream <folder>]   candidate for changed rules, same upstream commit",
    async run(argv) {
      const { values } = parse(argv, ["upstream"], ["replace"]);
      const upstream = upstreamFrom(values.upstream);
      return printCandidate(await candidate.rebase(git, { upstream, replace: values.replace }));
    },
  },

  ...updates({ git, repo: REPO, fork: FORK, parse, upstreamFrom }),

  rederive: {
    help: "[--commit <rev>] [--rules <rev>] [--upstream <folder>]   build the base again and compare",
    async run(argv) {
      const { values } = parse(argv, ["commit", "rules", "upstream"]);
      const upstream = upstreamFrom(values.upstream);
      const { commit = "HEAD", rules } = values;
      const result = await candidate.rederive(git, { upstream, commit, rules });
      console.log(`pinned  ${result.expected}\nrebuilt ${result.rebuilt}`);
      return result.matches ? 0 : 1;
    },
  },

  promote: {
    help: "<candidate> --expect <rev>   move main to a checked candidate, forward only",
    async run(argv) {
      const { values, positionals } = parse(argv, ["expect"]);
      if (!positionals[0] || !values.expect)
        throw new Error("promote needs a candidate and --expect");
      const commit = git.commitOf(positionals[0]);
      if (!commit) throw new Error(`no commit called ${positionals[0]}`);
      const hits = await commitHits(commit);
      const options = { candidate: commit, expect: values.expect, check: () => hits };
      console.log(`main is now ${promote(git, options)}`);
      return 0;
    },
  },

  gate: {
    help: "[--commit <rev>]   vendor and architecture rules over the final tree, and how much our rules touch",
    async run(argv) {
      const { values } = parseArgs({ args: argv, options: { commit: { type: "string" } } });
      const files = values.commit ? readCommit(REPO, values.commit) : readWorktree(REPO);
      const { hits: found, unusedAllowances } = gateHits(files);
      const ours = await hooks(values.commit ?? git.snapshot({ staged: false }));
      const hits = [...found, ...ours.hits];
      for (const line of ours.lines) console.log(line);
      for (const line of formatHits(hits)) console.error(line);
      if (values.commit && unusedAllowances.length > 0) {
        console.log(`note: vendor.json allows text that is gone: ${unusedAllowances.join("; ")}`);
      }
      console.log(`gate: ${hits.length} hits in ${files.length} files`);
      return hits.length === 0 ? 0 : 1;
    },
  },

  pii: {
    help: "[--commit <rev>]   personal details and keys in our files and commits",
    run(argv) {
      const { values } = parse(argv, ["commit"]);
      const { rules, authors, ordinary } = readFork("gates/pii.json");
      const words = pii.privateWords(process.env.FK_PII_WORDS);
      const classify = loadClassifier(FORK);
      const isOurs = (file) => classify(file) === "owned";
      const files = values.commit ? readCommit(REPO, values.commit) : readWorktree(REPO);
      const commits = pii.readCommits(git, values.commit ?? "HEAD");
      const past = pii.readHistory(git, values.commit ?? "HEAD", files);
      const names = pii.readOldNames(git, values.commit ?? "HEAD", files.concat(past));
      const hits = [
        ...pii.scanFiles([...files, ...past, ...names], { rules, words, ordinary, isOurs }),
        ...pii.scanCommits(commits, { rules, words, authors }),
      ];
      for (const { rule, where } of hits) console.error(`${where}  [${rule}]`);
      const looked = `${files.length} files, ${past.length} earlier versions, ${names.length} earlier names, ${commits.length} commits`;
      console.log(`pii: ${hits.length} hits in ${looked}`);
      return hits.length === 0 ? 0 : 1;
    },
  },

  run: {
    help: "[NAME=value ...] <command>   run with a temporary home and a scrubbed environment",
    run(argv) {
      const { defaultPort, cli } = readIdentity();
      return runIsolated({ argv, port: defaultPort, cli });
    },
  },

  egress: {
    help: "[--seconds <n>]   use the app and fail when it reaches for a host that is not listed",
    async run(argv) {
      const { values } = parse(argv, ["seconds"]);
      const { cli, defaultPort: port } = readIdentity();
      const { allow } = readFork("gates/egress-allow.json");
      const seconds = Number(values.seconds ?? 30);
      const { allowed, refused } = await egress({ repo: REPO, port, cli, allow, seconds });
      for (const [host, { times }] of Object.entries(allowed))
        console.log(`listed  ${host} x${times}`);
      for (const [host, { times, from }] of Object.entries(refused))
        console.log(`REFUSED ${host} x${times}\n  ${[from].flat().join("\n  ")}`);
      const count = Object.keys(refused).length;
      console.log(`egress: ${count} hosts that are not listed`);
      return count === 0 ? 0 : 1;
    },
  },

  mac: {
    help: "--out <folder> [--sign]   build the Mac app and start it once; --sign adds a copy signed on this Mac",
    run(argv) {
      const { values } = parse(argv, ["out"], ["sign"]);
      if (!values.out) throw new Error("mac needs --out <folder>");
      const { cli, defaultPort: port } = readIdentity();
      const out = path.resolve(values.out);
      return mac({ repo: REPO, port, cli, out, isSigned: values.sign });
    },
  },

  ios: {
    help: "--out <folder> [--simulator] [--demo]   build the iPhone app, without a signature",
    run(argv) {
      const { values } = parse(argv, ["out"], ["simulator", "demo"]);
      if (!values.out) throw new Error("ios needs --out <folder>");
      const { cli, defaultPort: port } = readIdentity();
      const out = path.resolve(values.out);
      const { simulator: isSimulator, demo: isDemo } = values;
      return ios({ repo: REPO, port, cli, out, isSimulator, isDemo });
    },
  },

  testflight: {
    help: "--key <file> --issuer <id> --team <id> [--archive <folder>] | --rehearse   sign and send the iPhone app",
    run(argv) {
      const { values } = parse(argv, ["key", "issuer", "team", "archive"], ["rehearse"]);
      return testflight({ identity: readIdentity(), values });
    },
  },

  install: {
    help: "install the dependencies exactly as locked",
    run: () => install(REPO, readIdentity()),
  },

  regen: {
    help: "--derived   write the lockfile and the route tree again",
    async run(argv) {
      const { values } = parse(argv, [], ["derived"]);
      if (!values.derived) throw new Error("regen needs --derived; ./fk rebase rebuilds the rest");
      const { added, removed, changed } = await regenerate(REPO, readIdentity());
      console.log(`regen: ${added.length} packages added, ${removed.length} removed`);
      for (const name of added) console.log(`  + ${name}`);
      for (const file of changed) console.log(`changed: ${file}`);
      return 0;
    },
  },

  radar: {
    help: "[--days <n>]   what other coding tools released, as Markdown",
    async run(argv) {
      const { values } = parse(argv, ["days"]);
      const sources = JSON.parse(fs.readFileSync(path.join(FORK, "radar/sources.json"), "utf8"));
      const token = process.env.GH_TOKEN;
      const days = Number(values.days ?? 7);
      const collected = await collect(sources, { days, now: Date.now(), fetch, token });
      process.stdout.write(digest(collected));
      return 0;
    },
  },

  models: {
    help: "takes over upstream's list of models when it is newer than ours",
    async run() {
      const file = path.join(FORK, LIST);
      const ours = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : undefined;
      const list = await latest(ours, { fetch });
      if (list) fs.writeFileSync(file, list.text);
      console.log(list ? `models: the list of ${list.date}` : "models: ours is the newest");
      return 0;
    },
  },

  tests: {
    help: testing.testsHelp,
    run: (argv) => testing.tests(argv, { repo: REPO, identity: readIdentity() }),
  },

  "compare-baseline": {
    help: testing.compareHelp,
    run: (argv) => testing.compareBaseline(argv, { repo: REPO }),
  },

  "save-baseline": {
    help: testing.saveBaselineHelp,
    run: (argv) => testing.saveBaseline(argv, { repo: REPO }),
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
