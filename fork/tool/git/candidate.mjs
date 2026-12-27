// `capture`, `rebase`, `sync` and `rederive`. None of them moves `main`.
import { DirTree } from "../transform/tree.mjs";
import { buildBase, inputDigest, tagBase, withTransformed } from "./base.mjs";
import { storeDirectory } from "./files.mjs";
import { captureAll, checkPatches, compareWithBase, PATCH_DIR, refresh } from "./patches.mjs";
import { baseRef, formatPin, isStableTag, PIN_FILE, readPin } from "./pin.mjs";
import { arrivedIn, takenIn } from "./take.mjs";
import { classifierOf, resolveBase } from "./verify.mjs";

const MAIN = "refs/heads/main";
const REGULAR = "100644";
const BEFORE_CAPTURE = "refs/fork/before-capture/";

const lines = (problems) => problems.map((problem) => problem.join(": "));

/** The working files as Git would store them, and the patches they should have. */
function freshPatches(git) {
  const tree = git.snapshot({ staged: false });
  const entries = git.entries(tree);
  const pin = readPin(git, entries);
  if (!pin) throw new Error("there is no base yet; run ./fk sync first");
  const baseTree = resolveBase(git, pin);
  const classify = classifierOf(git, entries);
  const base = git.entries(baseTree);
  const { edited, problems } = compareWithBase({ base, tree: entries, classify });
  if (problems.length > 0) throw new Error(lines(problems).join("\n"));
  return { tree, entries, patches: captureAll(git, { baseTree, tree, entries, edited }) };
}

/** Keeps a snapshot for good when it has one of `files` in a version that no commit of ours holds. */
function keepUncommitted(git, { tree, entries }, files) {
  const head = git.commitOf("HEAD");
  const committed = head ? git.entries(head) : new Map();
  const isOnlyHere = (file) =>
    entries.has(file) && entries.get(file).id !== committed.get(file)?.id;
  if (!files.some(isOnlyHere)) return;
  const date = `${Math.floor(Date.now() / 1000)} +0000`;
  const message = "The working files before ./fk capture replaced a patch\n";
  const commit = git.commitTree(tree, { message, date, parents: head ? [head] : [] });
  git.createRef(`${BEFORE_CAPTURE}${commit}`, commit);
}

/** Writes one patch per edited upstream file into the working folder; returns what changed. */
export function capture(git) {
  const { tree, entries, patches } = freshPatches(git);
  const folder = new DirTree(git.text(["rev-parse", "--show-toplevel"]));
  const isStale = ([file, bytes]) => {
    const stored = entries.get(file);
    return !stored || stored.mode !== REGULAR || !git.blob(stored.id).equals(bytes);
  };
  const written = [...patches].filter(isStale);
  const removed = [...entries.keys()].filter((f) => f.startsWith(PATCH_DIR) && !patches.has(f));
  // Look at everything first, so that a refusal leaves the folder as it was.
  for (const file of removed) {
    if (!file.endsWith(".patch")) throw new Error(`${file} is not a patch; move it elsewhere`);
  }
  for (const file of [...patches.keys(), ...removed]) folder.requireFile(file);
  // Git throws away what no ref reaches, so a patch that was never committed gets one.
  keepUncommitted(git, { tree, entries }, [...written.map(([file]) => file), ...removed]);
  for (const file of removed) folder.remove(file);
  for (const [file, bytes] of written) folder.replace(file, bytes);
  const after = freshPatches(git);
  const problems = checkPatches(git, after);
  if (problems.length > 0) {
    const cause = "Git does not store the patches as written; look for a rule about them in";
    throw new Error(`${cause} .gitattributes or .gitignore:\n${lines(problems).join("\n")}`);
  }
  const old = (file) => entries.has(file) && `git show ${entries.get(file).id}`;
  return [
    ...written.map(([file]) => (old(file) ? `${file} (before: ${old(file)})` : file)),
    ...removed.map((file) => `${file} (removed; before: ${old(file)})`),
  ];
}

const sameEntry = (a, b) => a.id === b.id && a.mode === b.mode;

/** Our edits on the old base. A patch that does not match its file is a problem: which is right? */
function currentEdits(git, { source, sourceTree, oldPin, classify }) {
  if (!oldPin) {
    const problems = checkPatches(git, { entries: source, patches: new Map() });
    return { edited: [], problems, oldBase: new Map() };
  }
  const baseTree = resolveBase(git, oldPin);
  const oldBase = git.entries(baseTree);
  const { edited, problems } = compareWithBase({ base: oldBase, tree: source, classify });
  const patches = captureAll(git, { baseTree, tree: sourceTree, entries: source, edited });
  problems.push(...checkPatches(git, { entries: source, patches }));
  return { edited, problems, oldBase };
}

/** Our edits to upstream files, merged onto the new base. All conflicts are reported at once. */
function refreshEdits(git, { source, sourceTree, oldPin, newBase, classify }) {
  const { edited, problems, oldBase } = currentEdits(git, { source, sourceTree, oldPin, classify });
  const refreshed = new Map();
  const stops = lines(problems);
  for (const file of edited) {
    const sides = {
      oldBase: oldBase.get(file),
      ours: source.get(file),
      newBase: newBase.get(file),
    };
    const result = refresh(git, file, sides);
    if (result instanceof Error) stops.push(result.message);
    else if (!sameEntry(result, sides.newBase)) refreshed.set(file, result);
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
  git.requireDirect(ref);
  git.requireNotCheckedOut(ref);
  const existing = git.commitOf(ref);
  if (existing && !replace)
    throw new Error(`candidate/${name} exists; pass --replace to rebuild it`);
  const entries = git.entries(source);
  const oldPin = readPin(git, entries);
  const built = await buildBase({ git, upstream, commit, entries });
  const pin = { tag, commit, digest: built.digest, base: built.base };
  const base = git.entries(built.base);
  const classify = classifierOf(git, entries);
  const edits = refreshEdits(git, {
    source: entries,
    sourceTree: source,
    oldPin,
    newBase: base,
    classify,
  });
  const tree = assemble(git, { source: entries, base, edits, pin, classify });
  const message = `chore: rebuild on upstream ${tag}\n\nBase: ${pin.base}\nInput-Digest: ${pin.digest}\n`;
  const date = git.text(["show", "-s", "--format=%cd", "--date=raw", parent]);
  const candidate = git.commitTree(tree, { message, date, parents: [parent] });
  tagBase(git, built);
  git.requireNotCheckedOut(ref);
  git.moveRef(ref, { from: existing, to: candidate });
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

/**
 * Tries our rules and patches on any upstream commit, and keeps nothing.
 * @returns `{ stops, arrived }`: a line for each place that does not fit, and the patches in `fork/taken` to delete
 */
export async function fit(git, { upstream, commit }) {
  const sourceTree = git.snapshot({ staged: false });
  const source = git.entries(sourceTree);
  const oldPin = readPin(git, source);
  if (!oldPin) throw new Error("there is no base yet; run ./fk sync first");
  const classify = classifierOf(git, source);
  return withTransformed({ git, upstream, commit, entries: source }, (root, report) => {
    const stops = report.failures.map(
      (f) => `[${f.rule}] ${f.file ? `${f.file}: ` : ""}${f.reason}`,
    );
    const newBase = git.entries(git.writeTree(storeDirectory(git, root)));
    try {
      refreshEdits(git, { source, sourceTree, oldPin, newBase, classify });
    } catch (error) {
      // A list has a heading; an error of one line is all there is.
      const [first, ...list] = error.message.split("\n").map((line) => line.trim());
      stops.push(...(list.length > 0 ? list : [first]));
    }
    const arrived = [...arrivedIn(upstream, commit, takenIn(source))];
    return { stops, arrived };
  });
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
