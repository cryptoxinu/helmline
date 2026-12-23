// One patch per upstream file we hook into, at the same path below `fork/patches/`. A patch is a
// record: the edited file itself is in the tree, and capturing it again must give the same bytes.
import * as path from "node:path";
import { isBinary } from "../transform/tree.mjs";
import { withScratch } from "./git.mjs";
import * as fs from "node:fs";

export const PATCH_DIR = "fork/patches/";
export const patchPath = (file) => `${PATCH_DIR}${file}.patch`;
export const patchedFile = (patch) => patch.slice(PATCH_DIR.length, -".patch".length);

const SYMLINK = "120000";
const REGULAR = "100644";
const DIFF = [
  "diff-tree",
  "-p",
  "--full-index",
  "--binary",
  "--no-renames",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  "--no-indent-heuristic",
  "--diff-algorithm=myers",
  "--unified=3",
  "--src-prefix=a/",
  "--dst-prefix=b/",
];

/** The `# why:` lines a person wrote on top of a patch. */
export function notesOf(patchText) {
  const lines = patchText.split("\n");
  const end = lines.findIndex((line) => !line.startsWith("#"));
  return lines
    .slice(0, end)
    .map((line) => `${line}\n`)
    .join("");
}

/** Whether a file is a patch the tool wrote, so that removing it loses nothing. */
export const isCaptured = (file, text) =>
  file.endsWith(".patch") && text.slice(notesOf(text).length).startsWith("diff --git a/");

/** Paths of upstream's that differ between a base and a tree: `{ edited, problems }`. */
export function compareWithBase({ base, tree, classify }) {
  const problems = [];
  const edited = [];
  for (const [file, was] of base) {
    if (classify(file) !== "upstream") continue;
    const now = tree.get(file);
    if (!now) problems.push([file, "deleted; remove an upstream file with a prune rule"]);
    else if (now.mode !== was.mode || now.id !== was.id) {
      if (now.mode === SYMLINK || was.mode === SYMLINK) {
        problems.push([file, "symlinks cannot be patched; use a replace rule"]);
      } else edited.push(file);
    }
  }
  for (const file of tree.keys()) {
    if (classify(file) === "upstream" && !base.has(file)) {
      problems.push([file, "new file outside our folders; move it to a path in owned-paths.txt"]);
    }
  }
  return { edited, problems };
}

/** The canonical patch text for one file, with the notes of the patch it replaces. */
function capture(git, baseTree, tree, file, notes = "") {
  const diff = git.bytes([...DIFF, baseTree, tree, "--", `:(literal)${file}`]);
  return Buffer.concat([Buffer.from(notes), diff]);
}

/** `Map(patch path -> bytes)` for every edited file. `entries` supplies the existing notes. */
export function captureAll(git, { baseTree, tree, entries, edited }) {
  const patches = new Map();
  for (const file of edited) {
    const existing = entries.get(patchPath(file));
    const notes = existing ? notesOf(git.blob(existing.id).toString("utf8")) : "";
    patches.set(patchPath(file), capture(git, baseTree, tree, file, notes));
  }
  return patches;
}

/** Compares everything below `fork/patches/` with fresh patches; nothing else may lie there. */
export function checkPatches(git, { entries, patches }) {
  const problems = [];
  for (const [file, bytes] of patches) {
    const stored = entries.get(file);
    if (!stored) problems.push([patchedFile(file), "edited without a patch; run ./fk capture"]);
    else if (stored.mode !== REGULAR) problems.push([file, "a patch must be a plain file"]);
    else if (!git.blob(stored.id).equals(bytes)) {
      problems.push([file, "does not match the source; edit the source and run ./fk capture"]);
    }
  }
  for (const file of entries.keys()) {
    if (!file.startsWith(PATCH_DIR) || patches.has(file)) continue;
    problems.push([file, "patches a file that is unchanged; run ./fk capture"]);
  }
  return problems;
}

/** Added and removed lines; the notes and the headers do not count. */
export function countLines(patches) {
  let lines = 0;
  for (const bytes of patches.values()) {
    const text = bytes.toString("utf8");
    const hunks = text.slice(Math.max(0, text.search(/^@@ /m)));
    lines += hunks.split("\n").filter((line) => /^[+-]/.test(line)).length;
  }
  return lines;
}

export function checkBudget(patches, { maxFiles, maxLines }) {
  const problems = [];
  const lines = countLines(patches);
  if (patches.size > maxFiles)
    problems.push(["budget", `${patches.size} patched files, ${maxFiles} at most`]);
  if (lines > maxLines) problems.push(["budget", `${lines} patched lines, ${maxLines} at most`]);
  return { problems, lines };
}

function mergeMode(file, was, ours, theirs) {
  if (ours === was) return theirs;
  if (theirs === was || theirs === ours) return ours;
  throw new Error(`${file}: we and upstream both changed its mode`);
}

/** Merges our edit onto a new base: `{ mode, id }`, or an Error that says why it cannot. */
export function refresh(git, file, { oldBase, ours, newBase }) {
  if (!newBase) return new Error(`${file}: upstream deleted or renamed it`);
  if (newBase.mode === SYMLINK) return new Error(`${file}: upstream made it a symlink`);
  const [base, mine, theirs] = git.blobs([oldBase.id, ours.id, newBase.id]);
  if (oldBase.id === newBase.id) {
    return { id: ours.id, mode: mergeMode(file, oldBase.mode, ours.mode, newBase.mode) };
  }
  if ([base, mine, theirs].some(isBinary)) return new Error(`${file}: a binary cannot be merged`);
  return withScratch((dir) => {
    const names = ["ours", "base", "theirs"].map((name) => path.join(dir, name));
    [mine, base, theirs].forEach((data, i) => fs.writeFileSync(names[i], data));
    const { status, stdout } = git.try(["merge-file", "-p", ...names]);
    if (status !== 0) return new Error(`${file}: our edit and upstream's change overlap`);
    const mode = mergeMode(file, oldBase.mode, ours.mode, newBase.mode);
    return { id: git.writeBlob(stdout), mode };
  });
}
