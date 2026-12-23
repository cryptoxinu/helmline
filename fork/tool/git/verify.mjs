// `./fk verify`: a tree equals its base, plus the captured patches, plus the paths we own.
import { createClassifier, parsePatterns } from "../transform/paths.mjs";
import { inputDigest } from "./base.mjs";
import * as patches from "./patches.mjs";
import { baseRef, readPin } from "./pin.mjs";

const CLASS_FILES = { owned: "fork/rules/owned-paths.txt", derived: "fork/rules/derived.txt" };
const BUDGET = "fork/gates/budget.json";

/** Path classes as the tree itself defines them. */
export function classifierOf(git, entries) {
  const read = (file) => {
    const entry = entries.get(file);
    if (!entry) throw new Error(`${file} is missing`);
    return parsePatterns(git.blob(entry.id).toString("utf8"));
  };
  return createClassifier({ owned: read(CLASS_FILES.owned), derived: read(CLASS_FILES.derived) });
}

/** The pinned base commit, after checking that it is what the pin says. */
export function resolveBase(git, pin) {
  const commit = git.commitOf(baseRef(pin.digest)) ?? git.commitOf(pin.base);
  const name = baseRef(pin.digest).replace("refs/tags/", "");
  if (!commit) throw new Error(`the base is not here; run: git fetch origin tag ${name}`);
  if (commit !== pin.base) throw new Error(`tag ${name} is not the commit in fork/UPSTREAM`);
  const text = git.text(["show", "-s", "--format=%B", commit]);
  for (const line of [`Upstream-Commit: ${pin.commit}`, `Input-Digest: ${pin.digest}`]) {
    if (!text.split("\n").includes(line)) throw new Error(`${name} does not say "${line}"`);
  }
  return commit;
}

function countClasses(entries, classify) {
  const counts = { owned: 0, derived: 0, upstream: 0 };
  for (const file of entries.keys()) counts[classify(file)]++;
  return counts;
}

/** Before the first base every file must be ours. */
function verifyWithoutBase(git, entries, classify) {
  const problems = [...entries.keys()]
    .filter((file) => classify(file) !== "owned")
    .map((file) => [file, "there is no base yet, so every file must be in owned-paths.txt"]);
  problems.push(...patches.checkPatches(git, { entries, patches: new Map() }));
  return { problems, pin: undefined, classes: countClasses(entries, classify) };
}

/**
 * @param tree a commit or tree id
 * @returns `{ problems: [[path, reason]], pin, classes, patched }`
 */
export function verifyTree(git, tree) {
  const entries = git.entries(tree);
  const classify = classifierOf(git, entries);
  const pin = readPin(git, entries);
  if (!pin) return verifyWithoutBase(git, entries, classify);
  const problems = [];
  if (inputDigest(entries, pin.commit) !== pin.digest) {
    problems.push(["fork/UPSTREAM", "the rules changed since the base was built; run ./fk rebase"]);
  }
  const baseTree = resolveBase(git, pin);
  const compared = patches.compareWithBase({
    base: git.entries(baseTree),
    tree: entries,
    classify,
  });
  const fresh = patches.captureAll(git, { baseTree, tree, entries, edited: compared.edited });
  const budget = patches.checkBudget(fresh, JSON.parse(git.blob(entries.get(BUDGET).id)));
  problems.push(...compared.problems, ...patches.checkPatches(git, { entries, patches: fresh }));
  problems.push(...budget.problems);
  const patched = { files: fresh.size, lines: budget.lines };
  return { problems, pin, classes: countClasses(entries, classify), patched };
}
