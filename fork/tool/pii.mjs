// `./fk pii`: finds text that names a person or is a key, in our files and in our commits. It says
// which rule and where, never the text itself, since its output lands in public logs.
import { createHash } from "node:crypto";
import * as fs from "node:fs";

const linesOf = (text, pattern) => {
  const found = [];
  for (const [index, line] of text.split("\n").entries())
    if (pattern.test(line)) found.push(index + 1);
  return found;
};

/** Below this many letters a name also turns up inside ordinary words of some language. */
const SHORT = 5;

/** The rule for the owner's own list. */
const WORD = "private-word";

function patternFor(word) {
  const escaped = word.normalize("NFC").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return word.length < SHORT ? `(?<!\\p{L})${escaped}(?!\\p{L})` : escaped;
}

/** The owner's own list of names, hosts and addresses; one per line, kept outside the repository. */
export function privateWords(file) {
  if (!file) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

/**
 * @param files `[{ path, data }]`
 * @param ordinary words that only look like a listed name, as patterns; keys and addresses are looked for in them all the same
 * @returns `[{ rule, where }]`
 */
export function scanFiles(files, { rules, words, isOurs, ordinary = [] }) {
  const patterns = rules.map(({ id, pattern }) => ({ id, pattern: new RegExp(pattern) }));
  const listed = words.length > 0 && new RegExp(words.map(patternFor).join("|"), "iu");
  const isOrdinary =
    ordinary.length > 0 && new RegExp(ordinary.map((o) => o.pattern).join("|"), "g");
  const hits = [];
  for (const { path, data } of files) {
    const name = path.normalize("NFC");
    const text = data.toString("utf8").normalize("NFC");
    const active = [
      ...(isOurs(path) ? patterns : []),
      ...(listed ? [{ id: WORD, pattern: listed }] : []),
    ];
    const named = active.filter(({ pattern }) => pattern.test(name));
    const place = named.length === 0 ? path : `a file in ${folderOf(name, named)}`;
    for (const { id } of named) hits.push({ rule: id, where: `the name of ${place}` });
    const plain = isOrdinary ? text.replace(isOrdinary, "") : text;
    for (const { id, pattern } of active)
      for (const line of linesOf(id === WORD ? plain : text, pattern))
        hits.push({ rule: id, where: `${place}:${line}` });
  }
  return hits;
}

/** The top folder of a file whose name is a hit, unless the folder is what gives it away. */
function folderOf(name, rules) {
  const top = name.slice(0, Math.max(0, name.indexOf("/")));
  return top && !rules.some(({ pattern }) => pattern.test(top)) ? top : "the repository";
}

/** Everyone a commit names, and what it says. */
export function scanCommits(commits, { rules, words, authors }) {
  const hits = [];
  for (const { id, names, emails, message } of commits) {
    const where = `commit ${id.slice(0, 10)}`;
    // GitHub signs the synthetic pull request merge as committer. Its service
    // address is distinct from the no-reply addresses allowed for authors.
    const allowed = (email, index) =>
      authors.some((end) => email.endsWith(end)) ||
      (index === 1 && names[index] === "GitHub" && email === ["noreply", "github.com"].join("@"));
    if (!emails.every(allowed)) hits.push({ rule: "author", where });
    const find = (text) =>
      scanFiles([{ path: "", data: Buffer.from(text) }], { rules, words, isOurs: () => true })[0];
    const named = find(names.join("\n"));
    if (named) hits.push({ rule: named.rule, where: `${where}, in its author` });
    const said = find(message);
    if (said) hits.push({ rule: said.rule, where: `${where}, in its message` });
  }
  return hits;
}

/** The commits of one revision, oldest included. */
export function readCommits(git, revision) {
  const text = git.text(["log", "--format=%H%x1f%an%x1f%cn%x1f%ae%x1f%ce%x1f%B%x1e", revision]);
  return text
    .split("\x1e")
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [id, author, committer, authorEmail, committerEmail, message] = record.split("\x1f");
      const names = [author, committer];
      return { id, names, emails: [authorEmail, committerEmail], message };
    });
}

const blobId = (data) =>
  createHash("sha1").update(`blob ${data.length}\0`).update(data).digest("hex");

/** Names that files had in an earlier commit and no longer have, with nothing in them. */
export function readOldNames(git, revision, files) {
  const current = new Set(files.map(({ path }) => path));
  // Every name enters a history through some commit's changes, a merge's included.
  const changes = ["log", "--root", "-m", "--no-renames", "--name-only", "-z", "--format="];
  const names = new Set(git.text([...changes, revision]).split("\0"));
  return [...names]
    .map((name) => name.replace(/^\n+/, ""))
    .filter((name) => name && !current.has(name))
    .map((path) => ({ path, data: Buffer.alloc(0) }));
}

/** Files that an earlier commit held and `files` no longer does: a pushed history shows them too. */
export function readHistory(git, revision, files) {
  const current = new Set(files.map(({ data }) => blobId(data)));
  const listed = new Map(
    git
      .text(["rev-list", "--objects", revision])
      .split("\n")
      .filter((line) => line.includes(" "))
      .map((line) => [line.slice(0, line.indexOf(" ")), line.slice(line.indexOf(" ") + 1)]),
  );
  const older = [...listed.keys()].filter((id) => !current.has(id));
  const input = `${older.join("\n")}\n`;
  const types =
    older.length === 0 ? [] : git.text(["cat-file", "--batch-check"], { input }).split("\n");
  const blobs = older.filter((_, index) => types[index].split(" ")[1] === "blob");
  return git.blobs(blobs).map((data, index) => ({ path: listed.get(blobs[index]), data }));
}
