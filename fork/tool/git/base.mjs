// A base commit: upstream's tree after our rules. A pure function of the upstream commit and of
// the files in INPUTS, so anyone can build it again and get the same commit id.
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { globToRegExp } from "../transform/paths.mjs";
import { sha256 } from "../transform/tree.mjs";
import { loadFormatter } from "../toolchain.mjs";
import { checkoutEntries, storeDirectory } from "./files.mjs";
import { withScratchAsync } from "./git.mjs";
import { baseRef } from "./pin.mjs";
import { arrivedIn, takenIn } from "./take.mjs";

/** Whatever can change a byte of the base, and nothing else. */
const INPUTS = [
  "fork/tool/transform/",
  "fork/rules/",
  "fork/taken/",
  "fork/identity.json",
  "fork/toolchain/",
].map(globToRegExp);

const inputEntries = (entries) =>
  [...entries].filter(([file]) => INPUTS.some((input) => input.test(file)));

export function inputDigest(entries, upstreamCommit) {
  const lines = inputEntries(entries)
    .map(([file, { mode, id }]) => `${mode} ${id} ${file}`)
    .sort();
  return sha256([`upstream ${upstreamCommit}`, ...lines].join("\0"));
}

const message = (commit, digest) =>
  `Generated base tree\n\nUpstream-Commit: ${commit}\nInput-Digest: ${digest}\n`;

export function describeFailures(report) {
  return report.failures
    .map((f) => `  [${f.rule}] ${f.file ? `${f.file}: ` : ""}${f.reason}`)
    .join("\n");
}

/**
 * Applies the rules and the transform code that `entries` holds to upstream's commit in a scratch
 * folder, and hands the folder to `use(root, report)`, whose result it returns.
 */
export async function withTransformed({ git, upstream, commit, entries }, use) {
  return withScratchAsync(async (scratch) => {
    const code = path.join(scratch, "code");
    const root = path.join(scratch, "tree");
    fs.mkdirSync(root);
    checkoutEntries(git, inputEntries(entries), code);
    checkoutEntries(upstream, upstream.entries(commit), root);
    const module = path.join(code, "fork/tool/transform/index.mjs");
    const { transform } = await import(pathToFileURL(module).href);
    const forkDir = path.join(code, "fork");
    const arrived = arrivedIn(upstream, commit, takenIn(entries));
    const formatter = loadFormatter(forkDir);
    return use(root, await transform({ root, forkDir, formatter, arrived }));
  });
}

/** Hands `use` a scratch copy of the `fork` folder that a commit or tree holds, and returns its result. */
export function withFork(git, tree, use) {
  return withScratchAsync((scratch) => {
    const files = [...git.entries(tree)].filter(([file]) => file.startsWith("fork/"));
    checkoutEntries(git, new Map(files), scratch);
    return use(path.join(scratch, "fork"));
  });
}

/** Builds the base in `git`. Moves no ref. @returns `{ base, digest, report }` */
export async function buildBase({ git, upstream, commit, entries }) {
  const digest = inputDigest(entries, commit);
  return withTransformed({ git, upstream, commit, entries }, (root, report) => {
    if (!report.ok) {
      throw new Error(`the rules do not fit this upstream commit:\n${describeFailures(report)}`);
    }
    const tree = git.writeTree(storeDirectory(git, root));
    const date = upstream.text(["show", "-s", "--format=%cd", "--date=raw", commit]);
    const base = git.commitTree(tree, { message: message(commit, digest), date });
    return { base, digest, report };
  });
}

/** Keeps a base under its own tag, which is never moved. */
export const tagBase = (git, { base, digest }) => git.createRef(baseRef(digest), base);
