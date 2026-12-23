// `capture`, `rebase`, `sync` and `promote`. Only `promote` moves `main`, and only forward.
import * as fs from "node:fs";
import * as path from "node:path";
import { buildBase, inputDigest, tagBase } from "./base.mjs";
import { captureAll, compareWithBase, PATCH_DIR, refresh } from "./patches.mjs";
import { baseRef, formatPin, isStableTag, PIN_FILE, readPin } from "./pin.mjs";
import { classifierOf, resolveBase, verifyTree } from "./verify.mjs";

const MAIN = "refs/heads/main";
const REGULAR = "100644";

/** Writes one patch per edited upstream file into the working folder; returns what changed. */
export function capture(git) {
  const tree = git.snapshot({ staged: false });
  const entries = git.entries(tree);
  const pin = readPin(git, entries);
  if (!pin) throw new Error("there is no base yet; run ./fk sync first");
  const baseTree = resolveBase(git, pin);
  const classify = classifierOf(git, entries);
  const { edited, problems } = compareWithBase({
    base: git.entries(baseTree),
    tree: entries,
    classify,
  });
  if (problems.length > 0) throw new Error(problems.map((p) => p.join(": ")).join("\n"));
  const patches = captureAll(git, { baseTree, tree, entries, edited });
  const top = git.text(["rev-parse", "--show-toplevel"]);
  const changed = [];
  for (const [file, bytes] of patches) {
    const stored = entries.get(file);
    if (stored && git.blob(stored.id).equals(bytes)) continue;
    fs.mkdirSync(path.dirname(path.join(top, file)), { recursive: true });
    fs.writeFileSync(path.join(top, file), bytes);
    changed.push(file);
  }
  for (const file of entries.keys()) {
    if (!file.startsWith(PATCH_DIR) || !file.endsWith(".patch") || patches.has(file)) continue;
    fs.rmSync(path.join(top, file));
    changed.push(`${file} (removed)`);
  }
  return changed;
}

/** Our edits to upstream files, merged onto the new base. All conflicts are reported at once. */
function refreshEdits(git, { source, oldPin, newBase, classify }) {
  if (!oldPin) return new Map();
  const oldBase = git.entries(resolveBase(git, oldPin));
  const { edited, problems } = compareWithBase({ base: oldBase, tree: source, classify });
  const refreshed = new Map();
  const stops = problems.map((problem) => problem.join(": "));
  for (const file of edited) {
    const sides = {
      oldBase: oldBase.get(file),
      ours: source.get(file),
      newBase: newBase.get(file),
    };
    const result = refresh(git, file, sides);
    if (result instanceof Error) stops.push(result.message);
    else refreshed.set(file, result);
  }
  if (stops.length > 0)
    throw new Error(`our patches do not fit the new base:\n  ${stops.join("\n  ")}`);
  return refreshed;
}

/** The candidate's tree: new base, our refreshed edits, our own paths, fresh patches, the pin. */
function assemble(git, { source, base, edits, pin, classify }) {
  const files = new Map([...base, ...edits]);
  for (const [file, entry] of source) {
    const kept = classify(file) === "owned" && !file.startsWith(PATCH_DIR);
    // A derived file keeps our last version until `./fk regen --derived` rewrites it.
    if (kept || (classify(file) === "derived" && base.has(file))) files.set(file, entry);
  }
  files.set(PIN_FILE, { mode: REGULAR, id: git.writeBlob(formatPin(pin)) });
  const patches = captureAll(git, {
    baseTree: pin.base,
    tree: git.writeTree(files),
    entries: source,
    edited: [...edits.keys()],
  });
  for (const [file, bytes] of patches) files.set(file, { mode: REGULAR, id: git.writeBlob(bytes) });
  return git.writeTree(files);
}

/**
 * Builds the base for `commit` with the rules in `source`, and a candidate branch on `parent`.
 * @param source tree id: the rules, our own files and our edits come from here
 */
async function makeCandidate(git, { upstream, tag, commit, source, parent, name, replace }) {
  const ref = `refs/heads/candidate/${name}`;
  const existing = git.commitOf(ref);
  if (existing && !replace)
    throw new Error(`candidate/${name} exists; pass --replace to rebuild it`);
  const entries = git.entries(source);
  const oldPin = readPin(git, entries);
  const built = await buildBase({ git, upstream, commit, entries });
  const pin = { tag, commit, digest: built.digest, base: built.base };
  const base = git.entries(built.base);
  const classify = classifierOf(git, entries);
  const edits = refreshEdits(git, { source: entries, oldPin, newBase: base, classify });
  const tree = assemble(git, { source: entries, base, edits, pin, classify });
  const message = `chore: rebuild on upstream ${tag}\n\nBase: ${pin.base}\nInput-Digest: ${pin.digest}\n`;
  const date = git.text(["show", "-s", "--format=%cd", "--date=raw", parent]);
  const candidate = git.commitTree(tree, { message, date, parents: [parent] });
  tagBase(git, built);
  git.bytes(["update-ref", ref, candidate, existing ?? "0".repeat(40)]);
  return { candidate, name: `candidate/${name}`, pin, report: built.report };
}

/** A candidate for a new upstream release, from the accepted `main`. */
export async function sync(git, { upstream, tag, commit, onto = MAIN, replace }) {
  if (!isStableTag(tag)) throw new Error(`${tag} is not a stable release tag like v1.2.3`);
  if (upstream.commitOf(`refs/tags/${tag}`) !== commit)
    throw new Error(`${tag} is not at ${commit}`);
  const parent = git.commitOf(onto);
  if (!parent) throw new Error(`no commit at ${onto}`);
  const old = readPin(git, git.entries(parent));
  if (old && !upstream.succeeds(["merge-base", "--is-ancestor", old.commit, commit])) {
    throw new Error(`${tag} does not descend from ${old.tag}, the release we are on`);
  }
  const options = { upstream, tag, commit, source: parent, parent, name: tag, replace };
  return makeCandidate(git, options);
}

/** A candidate for changed rules at the same upstream commit, from the working folder. */
export async function rebase(git, { upstream, replace }) {
  const source = git.snapshot({ staged: false });
  const entries = git.entries(source);
  const pin = readPin(git, entries);
  if (!pin) throw new Error("there is no base yet; run ./fk sync first");
  const parent = git.commitOf("HEAD");
  const { tag, commit } = pin;
  const name = `rules-${inputDigest(entries, commit).slice(0, 8)}`;
  return makeCandidate(git, { upstream, tag, commit, source, parent, name, replace });
}

/** Builds a commit's base again from upstream with the rules of `rules`; returns both ids. */
export async function rederive(git, { upstream, commit, rules = commit }) {
  const pin = readPin(git, git.entries(commit));
  if (!pin) throw new Error(`${commit} has no fork/UPSTREAM`);
  const entries = git.entries(rules);
  const { base } = await buildBase({ git, upstream, commit: pin.commit, entries });
  return {
    expected: pin.base,
    rebuilt: base,
    matches: base === pin.base,
    tag: baseRef(pin.digest),
  };
}

function worktreeOnMain(git) {
  const blocks = git.text(["worktree", "list", "--porcelain"]).split("\n\n");
  const found = blocks.find((block) => block.split("\n").includes(`branch ${MAIN}`));
  return found?.split("\n")[0].replace(/^worktree /, "");
}

/**
 * Moves `main` to a candidate: only from exactly `expect`, only forward, only after `check` passed
 * on that commit. A folder that has `main` checked out must be clean and is updated too.
 */
export function promote(git, { candidate, expect, check = () => [] }) {
  const target = git.commitOf(candidate);
  if (!target) throw new Error(`no commit called ${candidate}`);
  const expected = git.commitOf(expect);
  const current = git.commitOf(MAIN);
  if (!expected || expected !== current) throw new Error(`main is at ${current}, not at ${expect}`);
  if (!git.succeeds(["merge-base", "--is-ancestor", current, target])) {
    throw new Error(`${candidate} does not descend from main; rebuild it on the new tip`);
  }
  const problems = [...verifyTree(git, target).problems.map((p) => p.join(": ")), ...check(target)];
  if (problems.length > 0) throw new Error(`the candidate fails:\n  ${problems.join("\n  ")}`);
  const folder = worktreeOnMain(git);
  const checkout = folder && new git.constructor(folder);
  if (checkout?.text(["status", "--porcelain"]))
    throw new Error(`${folder} has uncommitted changes`);
  git.bytes(["update-ref", MAIN, target, current]);
  checkout?.bytes(["read-tree", "-m", "-u", current, target]);
  return target;
}
