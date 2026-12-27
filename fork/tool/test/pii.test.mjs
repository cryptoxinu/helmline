import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { readHistory, readOldNames, scanCommits, scanFiles } from "../pii.mjs";
import { Git } from "../git/git.mjs";
import { FORK, scratch } from "./fixture.mjs";

const { rules, authors, ordinary } = JSON.parse(
  fs.readFileSync(path.join(FORK, "gates/pii.json"), "utf8"),
);
const file = (text, name = "docs/a.md") => ({ path: name, data: Buffer.from(text) });
const rulesHit = (text, options = {}) =>
  scanFiles([file(text)], { rules, words: [], isOurs: () => true, ...options }).map((h) => h.rule);

// Written in parts, so that this file does not hold what it looks for.
const at = (name, host) => [name, host].join("@");
const samples = {
  "home-folder": ["", "Users", "somebody", "code"].join("/"),
  email: at("somebody", "mail.com"),
  tailnet: ["mac", "tail1234", "ts", "net"].join("."),
  key: ["ghp", "a".repeat(36)].join("_"),
};

test("each kind of personal detail is caught", () => {
  for (const [id, text] of Object.entries(samples)) assert.deepEqual(rulesHit(`see ${text}`), [id]);
  assert.deepEqual(rulesHit(["100", "101", "1", "2"].join(".")), ["tailnet"]);
});

test("made-up names in examples pass", () => {
  const fine = `/Users/me/x /home/<name> ${at("a", "example.com")} ${at("b", "x.invalid")} host.example.ts.net`;
  assert.deepEqual(rulesHit(fine), []);
});

test("upstream's files are searched for the private words only", () => {
  const text = `${samples.email}\nMy Mac is Zebra`;
  assert.deepEqual(rulesHit(text, { isOurs: () => false }), []);
  const hits = scanFiles([file(text)], { rules, words: ["zebra"], isOurs: () => false });
  assert.deepEqual(hits, [{ rule: "private-word", where: "docs/a.md:2" }]);
});

test("a short name counts on its own, a long one inside a word too", () => {
  const words = ["Mira", "Mirabelle"];
  assert.deepEqual(rulesHit("admirals", { words }), []);
  assert.deepEqual(rulesHit("mira_mac", { words }), ["private-word"]);
  assert.deepEqual(rulesHit("mirabelles", { words }), ["private-word"]);
});

test("a letter in the name of a keyboard key is no name; the same word beside it still is", () => {
  const words = ["Beth"];
  const keys = String.raw`hebrew_beth hebrew_finalbeth\nhebrew_gimel`;
  assert.deepEqual(rulesHit(keys, { words }), ["private-word"]);
  assert.deepEqual(rulesHit(keys, { words, ordinary }), []);
  for (const text of [
    `${keys} beth`,
    "hebrew beth",
    "hebrew_x_beth",
    "Hebrew_beth",
    "beth_hebrew_x",
  ])
    assert.deepEqual(rulesHit(text, { words, ordinary }), ["private-word"], text);
  assert.deepEqual(rulesHit(`hebrew_x ${samples.key}`, { ordinary }), ["key"]);
});

test("a commit by a real address, or with one in its message, is caught", () => {
  const bot = at("1+bot", "users.noreply.github.com");
  const commits = [
    { id: "1".repeat(40), names: ["bot"], emails: [bot, bot], message: "fix: a thing" },
    { id: "2".repeat(40), names: ["bot"], emails: [bot, samples.email], message: "fix: a thing" },
    { id: "3".repeat(40), names: ["bot"], emails: [bot, bot], message: `thanks ${samples.email}` },
  ];
  assert.deepEqual(scanCommits(commits, { rules, words: [], authors }), [
    { rule: "author", where: "commit 2222222222" },
    { rule: "email", where: "commit 3333333333, in its message" },
  ]);
});

test("a name with an accent is caught in a file and as a commit's author", () => {
  const words = ["Zo\u00eb"];
  const said = "by Zoe\u0308 today";
  assert.deepEqual(rulesHit(said, { words }), ["private-word"]);
  const emails = [at("1+bot", "users.noreply.github.com")];
  const commits = [{ id: "4".repeat(40), names: ["Zo\u00eb"], emails, message: "fix: a thing" }];
  assert.deepEqual(scanCommits(commits, { rules, words, authors }), [
    { rule: "private-word", where: "commit 4444444444, in its author" },
  ]);
});

test("a name is caught in the name of a file, however its accent is written, and not repeated", () => {
  const options = { rules, words: ["Zo\u00eb"], isOurs: () => true };
  const where = (name) => scanFiles([file("x Zo\u00eb", name)], options).map((hit) => hit.where);
  const inDocs = "a file in docs";
  assert.deepEqual(where("docs/Zoe\u0308.md"), [`the name of ${inDocs}`, `${inDocs}:1`]);
  assert.equal(where("Zoe\u0308/a.md")[0], "the name of a file in the repository");
});

/** A repository whose commits hold one file each, oldest first. */
function history(t, versions) {
  const git = new Git(scratch(t));
  git.bytes(["init", "-q"]);
  let parents = [];
  for (const [name, text] of versions) {
    const entries = [[name, { mode: "100644", id: git.writeBlob(Buffer.from(text)) }]];
    const about = { message: "x", date: "1700000000 +0000", parents };
    parents = [git.commitTree(git.writeTree(entries), about)];
  }
  return { git, last: parents[0] };
}

test("a file that a later commit took out is still read", (t) => {
  const { git, last } = history(t, [
    ["a.md", "old"],
    ["a.md", "new"],
  ]);
  const past = readHistory(git, last, [file("new", "a.md")]);
  assert.deepEqual(past, [{ path: "a.md", data: Buffer.from("old") }]);
});

test("the name a file had before a rename is still read", (t) => {
  const { git, last } = history(t, [
    ["zo\u00eb.md", "same"],
    ["b.md", "same"],
    ["a.md", "same"],
  ]);
  const names = readOldNames(git, last, [file("same", "a.md")]).map(({ path }) => path);
  assert.deepEqual(names.sort(), ["b.md", "zo\u00eb.md"]);
});

test("GitHub can commit a pull request merge while both identities remain checked", () => {
  const author = at("1+bot", "users.noreply.github.com");
  const service = at("noreply", "github.com");
  const merge = {
    id: "7".repeat(40),
    names: ["bot", "GitHub"],
    emails: [author, service],
    message: "Merge pull request",
  };
  const hits = (changes) =>
    scanCommits([{ ...merge, ...changes }], { rules, words: [], authors }).map((h) => h.rule);
  assert.deepEqual(hits({}), []);
  assert.deepEqual(hits({ emails: [samples.email, service] }), ["author"]);
  assert.deepEqual(hits({ emails: [author, at("other", "github.com")] }), ["author"]);
  assert.deepEqual(hits({ names: ["bot", "other"] }), ["author"]);
  assert.deepEqual(hits({ names: ["GitHub", "bot"], emails: [service, author] }), ["author"]);
  assert.deepEqual(hits({ message: samples.email }), ["email"]);
});
