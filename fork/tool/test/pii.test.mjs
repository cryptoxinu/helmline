import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { readHistory, scanCommits, scanFiles } from "../pii.mjs";
import { Git } from "../git/git.mjs";
import { FORK, scratch } from "./fixture.mjs";

const { rules, authors } = JSON.parse(fs.readFileSync(path.join(FORK, "gates/pii.json"), "utf8"));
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

test("a file that a later commit took out is still read", (t) => {
  const git = new Git(scratch(t));
  git.bytes(["init", "-q"]);
  const commit = (text, parents) => {
    const entries = [["a.md", { mode: "100644", id: git.writeBlob(Buffer.from(text)) }]];
    return git.commitTree(git.writeTree(entries), {
      message: "x",
      date: "1700000000 +0000",
      parents,
    });
  };
  const last = commit("new", [commit("old", [])]);
  const past = readHistory(git, last, [file("new", "a.md")]);
  assert.deepEqual(past, [{ path: "a.md", data: Buffer.from("old") }]);
});
