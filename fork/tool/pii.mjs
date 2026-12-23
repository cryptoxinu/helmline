// `./fk pii`: finds text that names a person or is a key, in our files and in our commits. It says
// which rule and where, never the text itself, since its output lands in public logs.
import * as fs from "node:fs";

const linesOf = (text, pattern) => {
  const found = [];
  for (const [index, line] of text.split("\n").entries())
    if (pattern.test(line)) found.push(index + 1);
  return found;
};

const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The owner's own list of names, hosts and addresses; one per line, kept outside the repository. */
export function privateWords(file) {
  if (!file) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

/** @param files `[{ path, data }]` @returns `[{ rule, where }]` */
export function scanFiles(files, { rules, words, isOurs }) {
  const patterns = rules.map(({ id, pattern }) => ({ id, pattern: new RegExp(pattern) }));
  const listed = words.length > 0 && new RegExp(words.map(escape).join("|"), "i");
  const hits = [];
  for (const { path, data } of files) {
    const text = data.toString("latin1");
    const active = [
      ...(isOurs(path) ? patterns : []),
      ...(listed ? [{ id: "private-word", pattern: listed }] : []),
    ];
    for (const { id, pattern } of active) {
      if (pattern.test(path))
        hits.push({ rule: id, where: `the name of a file in ${path.split("/")[0]}` });
      for (const line of linesOf(text, pattern)) hits.push({ rule: id, where: `${path}:${line}` });
    }
  }
  return hits;
}

/** Everyone a commit names, and what it says. */
export function scanCommits(commits, { rules, words, authors }) {
  const hits = [];
  for (const { id, emails, message } of commits) {
    const where = `commit ${id.slice(0, 10)}`;
    if (emails.some((email) => !authors.some((end) => email.endsWith(end))))
      hits.push({ rule: "author", where });
    const data = Buffer.from(message, "latin1");
    const [first] = scanFiles([{ path: "", data }], { rules, words, isOurs: () => true });
    if (first) hits.push({ rule: first.rule, where: `${where}, in its message` });
  }
  return hits;
}

/** The commits of one revision, oldest included. */
export function readCommits(git, revision) {
  const text = git.text(["log", "--format=%H%x1f%ae%x1f%ce%x1f%B%x1e", revision]);
  return text
    .split("\x1e")
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [id, author, committer, message] = record.split("\x1f");
      return { id, emails: [author, committer], message };
    });
}
