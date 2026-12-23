// The files a gate judges: a commit, or the files of a working folder that Git would keep.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const MAX_OUTPUT = 1 << 30;
const git = (repo, args, options = {}) =>
  execFileSync("git", ["-C", repo, ...args], { maxBuffer: MAX_OUTPUT, ...options });

const byCodeUnit = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

/** Splits `git cat-file --batch` output: a header line, the bytes, a newline, per object. */
function parseBatch(output, entries) {
  let at = 0;
  return entries.map((entry) => {
    const end = output.indexOf(10, at);
    const [, type, size] = output.toString("latin1", at, end).split(" ");
    if (type !== "blob") throw new Error(`cannot read ${entry.path}: ${type ?? "missing"}`);
    const start = end + 1;
    at = start + Number(size) + 1;
    return { path: entry.path, data: output.subarray(start, start + Number(size)) };
  });
}

/** `[{ path, data }]` of one commit, read from Git's objects and never from disk. */
export function readCommit(repo, revision) {
  const listing = git(repo, ["ls-tree", "-r", "-z", "--full-tree", revision]).toString("utf8");
  const entries = listing
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const [meta, file] = [line.slice(0, line.indexOf("\t")), line.slice(line.indexOf("\t") + 1)];
      const [, type, id] = meta.split(" ");
      return { type, id, path: file };
    })
    .filter((entry) => entry.type === "blob");
  if (entries.length === 0) return [];
  const input = `${entries.map((entry) => entry.id).join("\n")}\n`;
  const output = git(repo, ["cat-file", "--batch"], { input });
  return parseBatch(output, entries).sort(byCodeUnit);
}

/** Tracked and new files, without ignored ones. A symlink reads as its target. */
export function readWorktree(repo) {
  const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  const names = new Set(git(repo, args).toString("utf8").split("\0").filter(Boolean));
  const files = [];
  for (const name of names) {
    const full = path.join(repo, name);
    const stat = fs.lstatSync(full, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink())
      files.push({ path: name, data: Buffer.from(fs.readlinkSync(full)) });
    else if (stat?.isFile()) files.push({ path: name, data: fs.readFileSync(full) });
  }
  return files.sort(byCodeUnit);
}
