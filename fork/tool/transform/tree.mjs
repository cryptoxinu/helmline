// A folder on disk seen as a tree of files. Never follows a symlink out of a file's own path.
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

const BINARY_PROBE_BYTES = 8000;

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const isBinary = (buffer) => buffer.subarray(0, BINARY_PROBE_BYTES).includes(0);

export class DirTree {
  constructor(root) {
    this.root = path.resolve(root);
  }

  abs(file) {
    const full = path.resolve(this.root, file);
    if (!full.startsWith(this.root + path.sep)) throw new Error(`path leaves the tree: ${file}`);
    return full;
  }

  /** Every file and symlink, sorted by code unit so that the order never depends on the locale. */
  list() {
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(path.join(this.root, dir), { withFileTypes: true })) {
        const rel = dir ? `${dir}/${entry.name}` : entry.name;
        if (rel === ".git") continue;
        if (entry.isDirectory()) walk(rel);
        else files.push(rel);
      }
    };
    walk("");
    return files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  /** Refuses a path that is a symlink or lies behind one: a write there changes another file. */
  requirePlain(file) {
    let current = this.abs(file);
    while (current !== this.root) {
      if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) {
        throw new Error(`${file}: ${path.relative(this.root, current)} is a symlink`);
      }
      current = path.dirname(current);
    }
  }

  /** Refuses a path that holds anything but a plain file; an absent path is fine. */
  requireFile(file) {
    this.requirePlain(file);
    const found = fs.lstatSync(this.abs(file), { throwIfNoEntry: false });
    if (found && !found.isFile()) throw new Error(`${file} is not a plain file`);
  }

  exists(file) {
    return fs.lstatSync(this.abs(file), { throwIfNoEntry: false }) !== undefined;
  }

  isSymlink(file) {
    return fs.lstatSync(this.abs(file)).isSymbolicLink();
  }

  mode(file) {
    const stat = fs.lstatSync(this.abs(file));
    if (stat.isSymbolicLink()) return "120000";
    return stat.mode & 0o111 ? "100755" : "100644";
  }

  /** A symlink reads as its target text, the way Git stores it. */
  read(file) {
    const full = this.abs(file);
    return this.isSymlink(file) ? Buffer.from(fs.readlinkSync(full)) : fs.readFileSync(full);
  }

  /** Text of a regular text file; undefined for binaries and symlinks. */
  readText(file) {
    if (this.isSymlink(file)) return undefined;
    const buffer = this.read(file);
    return isBinary(buffer) ? undefined : buffer.toString("utf8");
  }

  /** Keeps the file's mode when it exists. */
  write(file, data) {
    this.requirePlain(file);
    const full = this.abs(file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, data);
  }

  /** Writes beside the target and renames, so that a reader never sees half a file. */
  replace(file, data) {
    this.requirePlain(file);
    const full = this.abs(file);
    const beside = `${full}.${process.pid}.tmp`;
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(beside, data, { flag: "wx", mode: 0o644 });
    try {
      fs.renameSync(beside, full);
    } catch (error) {
      fs.rmSync(beside);
      throw error;
    }
  }

  remove(file) {
    if (path.posix.dirname(file) !== ".") this.requirePlain(path.posix.dirname(file));
    fs.rmSync(this.abs(file), { recursive: true, force: true });
    this.removeEmptyParents(file);
  }

  move(from, to) {
    this.requirePlain(path.posix.dirname(from) === "." ? to : path.posix.dirname(from));
    this.requirePlain(to);
    const target = this.abs(to);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.renameSync(this.abs(from), target);
    this.removeEmptyParents(from);
  }

  removeEmptyParents(file) {
    let dir = path.dirname(this.abs(file));
    while (dir !== this.root && fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
      dir = path.dirname(dir);
    }
  }

  /** One digest over every path, mode and content. */
  hash() {
    const lines = this.list().map((f) => `${this.mode(f)} ${sha256(this.read(f))} ${f}`);
    return sha256(lines.join("\0"));
  }
}
