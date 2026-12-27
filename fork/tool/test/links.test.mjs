import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { FORK } from "./fixture.mjs";

const REPO = path.dirname(FORK);
const read = (file) => fs.readFileSync(path.join(REPO, file), "utf8");
const { repo, domain } = JSON.parse(read("fork/identity.json"));

/** `[file, link]` for every link of the app and the guides into a file of this repository. */
function linksToFiles() {
  const link = String.raw`(github\.com/${repo}/blob|raw\.githubusercontent\.com/${repo})/main/[A-Za-z0-9_./-]+`;
  const where = ["apps", "packages", "scripts", "docs", ":!*.test.*"];
  const found = execFileSync("git", ["grep", "-IoE", link, "--", ...where], {
    cwd: REPO,
    encoding: "utf8",
    maxBuffer: 2 ** 26,
  });
  return found
    .trim()
    .split("\n")
    .map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)]);
}

/** Read by an agent, which is told to go on when it is not there. */
const OPTIONAL = [".github/triage/PLAYBOOK.md"];

test("a link to a page of ours leads to one that exists", () => {
  const links = linksToFiles().map(([file, link]) => [
    file,
    link.split("/main/")[1].replace(/\.$/, ""),
  ]);
  assert.ok(links.length > 10);
  const dead = links.filter(
    ([, page]) => !OPTIONAL.includes(page) && !fs.existsSync(path.join(REPO, page)),
  );
  assert.deepEqual(dead, []);
});

test("nobody is sent to an installer or a package that we do not publish", () => {
  const offers = String.raw`scripts/install\.(sh|ps1)|npm (i|install|uninstall) -g helmline|helmline/releases"`;
  const where = ["apps", "packages", "scripts", "docs/user", ":!*.test.*", ":!apps/desktop"];
  // `git grep` ends with 1 when it finds nothing.
  assert.throws(
    () =>
      execFileSync("git", ["grep", "-InE", offers, "--", ...where], {
        cwd: REPO,
        encoding: "utf8",
      }),
    (error) => error.status === 1,
  );
});

test("what a person opens or gets written into a project does not lead to a domain nobody has", () => {
  for (const file of [
    "apps/mobile/src/features/settings/lib/legal-document-url.ts",
    "apps/server/src/project/ManagedProjectFolders.ts",
  ])
    assert.ok(!read(file).includes(domain), file);
});
