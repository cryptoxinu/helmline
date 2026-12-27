// Git plumbing for one repository, away from the person's own Git settings, hooks and attributes.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const MAX_OUTPUT = 1 << 30;
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const NO_OBJECT = "0".repeat(40);

/** Repository settings that would change the bytes of a commit or a diff. */
const PINNED = [
  `core.hooksPath=${os.devNull}`,
  "core.quotePath=true",
  "i18n.commitEncoding=UTF-8",
  "diff.interHunkContext=0",
  "diff.suppressBlankEmpty=false",
].flatMap((setting) => ["-c", setting]);

/** Every commit the tool writes carries this identity, never the person's. */
const BOT = { name: "fork-bot", email: "fork-bot@example.invalid" };

function environment(extra) {
  const kept = Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"));
  return {
    ...Object.fromEntries(kept),
    LC_ALL: "C",
    GIT_CONFIG_GLOBAL: os.devNull,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ATTR_SOURCE: EMPTY_TREE,
    GIT_TERMINAL_PROMPT: "0",
    ...extra,
  };
}

export class Git {
  constructor(directory) {
    this.directory = directory;
  }

  /** Runs Git and returns `{ status, stdout }`; other failures throw. */
  try(args, { input, env = {} } = {}) {
    const command = ["-C", this.directory, ...PINNED, ...args];
    const options = { input, env: environment(env), maxBuffer: MAX_OUTPUT };
    const { status, stdout, stderr, error } = spawnSync("git", command, options);
    if (error) throw error;
    return { status, stdout, stderr: stderr.toString() };
  }

  bytes(args, options) {
    const { status, stdout, stderr } = this.try(args, options);
    if (status !== 0) throw new Error(`git ${args[0]} failed: ${stderr.trim()}`);
    return stdout;
  }

  text(args, options) {
    return this.bytes(args, options).toString("utf8").trim();
  }

  succeeds(args) {
    return this.try(args).status === 0;
  }

  /** The commit a name points to, or undefined. */
  commitOf(name) {
    const { status, stdout } = this.try(["rev-parse", "--verify", "-q", `${name}^{commit}`]);
    return status === 0 ? stdout.toString().trim() : undefined;
  }

  /** `Map(path -> { mode, id })` of a commit or tree. */
  entries(tree) {
    const listing = this.bytes(["ls-tree", "-r", "-z", "--full-tree", tree]).toString("utf8");
    const entries = new Map();
    for (const line of listing.split("\0").filter(Boolean)) {
      const tab = line.indexOf("\t");
      const [mode, type, id] = line.slice(0, tab).split(" ");
      if (type !== "blob") throw new Error(`${line.slice(tab + 1)} is a ${type}, not a file`);
      entries.set(line.slice(tab + 1), { mode, id });
    }
    return entries;
  }

  /** Contents for blob ids, in order. */
  blobs(ids) {
    if (ids.length === 0) return [];
    const output = this.bytes(["cat-file", "--batch"], { input: `${ids.join("\n")}\n` });
    let at = 0;
    return ids.map((id) => {
      const end = output.indexOf(10, at);
      const [, type, size] = output.toString("latin1", at, end).split(" ");
      if (type !== "blob") throw new Error(`object ${id} is missing`);
      const start = end + 1;
      at = start + Number(size) + 1;
      return output.subarray(start, start + Number(size));
    });
  }

  blob(id) {
    return this.blobs([id])[0];
  }

  writeBlob(data) {
    return this.text(["hash-object", "-w", "--stdin", "--no-filters"], { input: data });
  }

  /** Stores a tree given its entries, through an index of its own. */
  writeTree(entries) {
    return withScratch((dir) => {
      const env = { GIT_INDEX_FILE: path.join(dir, "index") };
      const input = [...entries].map(([file, e]) => `${e.mode} ${e.id}\t${file}\0`).join("");
      this.bytes(["update-index", "-z", "--index-info"], { input, env });
      return this.text(["write-tree"], { env });
    });
  }

  /** The tree of the staged files, or of the working files as Git would commit them. */
  snapshot({ staged }) {
    return withScratch((dir) => {
      const index = path.join(dir, "index");
      const real = path.resolve(this.directory, this.text(["rev-parse", "--git-path", "index"]));
      if (fs.existsSync(real)) copyIndex(real, index);
      // Attributes count here: this must store files the way `git add` does.
      const env = { GIT_INDEX_FILE: index, GIT_ATTR_SOURCE: undefined };
      if (!staged) this.bytes(["add", "--all", "--", ":/"], { env });
      return this.text(["write-tree"], { env });
    });
  }

  /** A commit that depends on nothing but its arguments. `date` is in Git's own format. */
  commitTree(tree, { message, date, parents = [] }) {
    const env = {
      GIT_AUTHOR_NAME: BOT.name,
      GIT_AUTHOR_EMAIL: BOT.email,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_NAME: BOT.name,
      GIT_COMMITTER_EMAIL: BOT.email,
      GIT_COMMITTER_DATE: date,
    };
    const parentArgs = parents.flatMap((parent) => ["-p", parent]);
    return this.text(["commit-tree", tree, ...parentArgs], { input: message, env });
  }

  /** Moves `ref` itself from `from` (undefined: it must not exist), and nothing it might point at. */
  moveRef(ref, { from, to }) {
    this.requireDirect(ref);
    this.bytes(["update-ref", "--no-deref", ref, to, from ?? NO_OBJECT]);
  }

  /** A symbolic ref passes its updates on to another branch, so the tool never writes one. */
  requireDirect(ref) {
    if (this.succeeds(["symbolic-ref", "-q", ref])) {
      throw new Error(`${ref} is a symbolic ref; delete it first`);
    }
  }

  /** Moving a branch that a folder has checked out would turn its files into a change that undoes the move. */
  requireNotCheckedOut(ref) {
    const blocks = this.text(["worktree", "list", "--porcelain"]).split("\n\n");
    const found = blocks.find((block) => block.split("\n").includes(`branch ${ref}`));
    if (!found) return;
    const name = ref.replace("refs/heads/", "");
    const folder = found.split("\n")[0].replace(/^worktree /, "");
    throw new Error(
      `${name} is checked out in ${folder}; first run: git -C ${folder} switch --detach`,
    );
  }

  /** Creates a ref; never moves one. */
  createRef(ref, commit) {
    this.requireDirect(ref);
    const existing = this.commitOf(ref);
    if (existing === commit) return;
    if (existing) throw new Error(`${ref} already exists and points elsewhere; it never moves`);
    this.moveRef(ref, { to: commit });
  }
}

/**
 * Git trusts an entry that is older than its index, and compares the content of any other. A copy
 * with a new time would hide an edit made in the same second as the last `git add`.
 */
function copyIndex(from, to) {
  fs.copyFileSync(from, to);
  const seconds = Math.floor(fs.statSync(from).mtimeMs / 1000);
  fs.utimesSync(to, seconds, seconds);
}

export function withScratch(work) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-git-"));
  try {
    const result = work(dir);
    if (typeof result?.then !== "function") return result;
    throw new Error("withScratch is for synchronous work; use withScratchAsync");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function withScratchAsync(work) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-git-"));
  try {
    return await work(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
