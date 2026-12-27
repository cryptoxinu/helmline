// Upstream's own later fixes, taken over before the release that brings them: one patch each in
// `fork/taken/`, applied to upstream's tree before any rule, so that a rule sees one text either way.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

/** `03-1f18c56534b.patch`: the order, and upstream's commit. */
const NAME = /^\d\d-([0-9a-f]{11})\.patch$/;

/** @returns `[{ name, commit }]` in the order they apply */
export const parseTaken = (names) =>
  names.toSorted().map((name) => {
    const commit = name.match(NAME)?.[1];
    if (!commit) throw new Error(`fork/taken/${name}: expected a name like 01-1f18c56534b.patch`);
    return { name, commit };
  });

export const readTaken = (forkDir) => {
  const folder = path.join(forkDir, "taken");
  return fs.existsSync(folder) ? parseTaken(fs.readdirSync(folder)) : [];
};

/** The files that a patch writes. */
export const filesOfPatch = (text) =>
  [...text.matchAll(/^diff --git a\/.+ b\/(.+)$/gm)].map(([, file]) => file);

/** A folder that is no repository: Git must not look for one around it. */
function gitApply(root, patch) {
  const args = ["apply", "--whitespace=nowarn", patch];
  const env = {
    PATH: process.env.PATH,
    LC_ALL: "C",
    GIT_CONFIG_GLOBAL: os.devNull,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CEILING_DIRECTORIES: path.dirname(root),
  };
  return spawnSync("git", args, { cwd: root, env, encoding: "utf8" });
}

/** @param arrived commits that upstream's tree already holds; their patches are left out */
export function applyTaken(tree, report, { forkDir, arrived }) {
  for (const { name, commit } of readTaken(forkDir)) {
    const file = path.join(forkDir, "taken", name);
    if (arrived.has(commit)) {
      report.notice(`taken ${name}`, "arrived upstream; delete the patch");
      continue;
    }
    const { status, stderr, error } = gitApply(tree.root, file);
    if (error) throw error;
    if (status !== 0) {
      report.fail(`taken ${name}`, stderr.trim().split("\n")[0]);
      continue;
    }
    for (const changed of filesOfPatch(fs.readFileSync(file, "utf8"))) {
      if (tree.exists(changed)) report.changed.add(changed);
    }
    report.hit(`taken ${name}`, 1);
  }
}
