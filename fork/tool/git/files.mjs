// Copies a stored tree to disk and back, byte for byte: no filters, no line-ending changes.
import * as fs from "node:fs";
import * as path from "node:path";
import { DirTree } from "../transform/tree.mjs";

const SYMLINK = "120000";
const EXECUTABLE = "100755";
const CHUNK = 2000;

/** @param entries `[path, { mode, id }]` pairs */
export function checkoutEntries(git, entries, root) {
  const list = [...entries];
  for (let i = 0; i < list.length; i += CHUNK) {
    const chunk = list.slice(i, i + CHUNK);
    const contents = git.blobs(chunk.map(([, entry]) => entry.id));
    chunk.forEach(([file, { mode }], index) => {
      const target = path.join(root, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (mode === SYMLINK) fs.symlinkSync(contents[index].toString("utf8"), target);
      else fs.writeFileSync(target, contents[index], { mode: mode === EXECUTABLE ? 0o755 : 0o644 });
    });
  }
}

/** Stores every file below `root` in `git`; returns `Map(path -> { mode, id })`. */
export function storeDirectory(git, root) {
  const tree = new DirTree(root);
  const files = tree.list();
  const entries = new Map(files.map((file) => [file, { mode: tree.mode(file) }]));
  const regular = files.filter((file) => entries.get(file).mode !== SYMLINK);
  const quoted = regular.map((file) => JSON.stringify(tree.abs(file)));
  // Quoted paths are C strings to Git; ours need quoting only for a newline, which it reads too.
  const input = regular.some((file) => file.includes("\n"))
    ? `${quoted.join("\n")}\n`
    : `${regular.map((file) => tree.abs(file)).join("\n")}\n`;
  const ids = regular.length
    ? git.text(["hash-object", "-w", "--no-filters", "--stdin-paths"], { input }).split("\n")
    : [];
  regular.forEach((file, index) => (entries.get(file).id = ids[index]));
  for (const file of files) entries.get(file).id ??= git.writeBlob(tree.read(file));
  return entries;
}
