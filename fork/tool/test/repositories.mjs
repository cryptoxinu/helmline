// Two small Git repositories for the tests: an invented upstream with releases, and our fork of it.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import * as candidate from "../git/candidate.mjs";
import { Git } from "../git/git.mjs";
import { promote } from "../git/promote.mjs";
import { verifyTree } from "../git/verify.mjs";
import * as fixture from "./fixture.mjs";

const PERSON = { name: "Someone", email: "someone@example.invalid" };

/** Commits everything in a folder as an ordinary person would, at a fixed time. */
export function commitAll(folder, message, date = "2026-01-01T00:00:00Z") {
  const run = (...args) =>
    execFileSync("git", ["-C", folder, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_AUTHOR_NAME: PERSON.name,
        GIT_AUTHOR_EMAIL: PERSON.email,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_NAME: PERSON.name,
        GIT_COMMITTER_EMAIL: PERSON.email,
        GIT_COMMITTER_DATE: date,
      },
    }).trim();
  if (!fs.existsSync(path.join(folder, ".git"))) run("init", "-q", "-b", "main");
  run("add", "--all");
  run("commit", "-q", "--allow-empty", "-m", message);
  return run("rev-parse", "HEAD");
}

const MIDDLE = Array.from({ length: 12 }, (_, i) => `export const line${i} = ${i};`).join("\n");

/** An upstream file we hook into: something at the top, something at the bottom. */
export const serverSource = ({ top = "export const top = 1;", bottom = "export const end = 1;" }) =>
  `${top}\n${MIDDLE}\n${bottom}\n`;
export const SERVER = "apps/server/src/server.ts";
export const HOOK = `import { hook } from "../../../packages/fork-core/hook.ts";`;

const BUDGET = JSON.stringify({ maxFiles: 2, maxLines: 10 });
const OWNED = "README.md\nfork/\npackages/fork-*/**\n";

/**
 * `upstream.release(tag, files)` commits files on upstream and tags them.
 * `fork.write(files)`, `fork.commit(message)` work in our repository; `fork.git` runs the tool's Git.
 */
export function buildRepositories(t) {
  const dir = fixture.scratch(t);
  const built = fixture.buildFixture(t);
  const up = path.join(dir, "upstream");
  fs.renameSync(built.root, up);
  const upstream = {
    folder: up,
    git: new Git(up),
    release(tag, files = {}) {
      fixture.writeFiles(up, files);
      const commit = commitAll(up, tag);
      execFileSync("git", ["-C", up, "tag", tag]);
      return commit;
    },
  };
  const folder = path.join(dir, "fork-repo");
  fs.mkdirSync(folder);
  fs.renameSync(built.forkDir, path.join(folder, "fork"));
  fs.cpSync(path.join(fixture.FORK, "toolchain"), path.join(folder, "fork/toolchain"), {
    recursive: true,
  });
  fs.cpSync(path.join(fixture.FORK, "tool/transform"), path.join(folder, "fork/tool/transform"), {
    recursive: true,
  });
  fixture.writeFiles(folder, {
    "README.md": "Ours\n",
    "fork/rules/owned-paths.txt": OWNED,
    "fork/gates/budget.json": BUDGET,
    "packages/fork-core/hook.ts": "export const hook = 1;\n",
  });
  const fork = {
    folder,
    git: new Git(folder),
    write: (files) => fixture.writeFiles(folder, files),
    read: (file) => fs.readFileSync(path.join(folder, file), "utf8"),
    remove: (file) => fs.rmSync(path.join(folder, file)),
    commit: (message, date) => commitAll(folder, message, date),
    /** Promotes the way a person does: step off main, move it, step back on. */
    promote(name, options) {
      const run = (...args) => execFileSync("git", ["-C", folder, "switch", "-q", ...args]);
      run("--detach");
      try {
        return promote(new Git(folder), { candidate: name, expect: "main", ...options });
      } finally {
        run("main");
      }
    },
    run: (...args) => execFileSync("git", ["-C", folder, ...args], { encoding: "utf8" }).trim(),
  };
  fork.commit("start");
  return { dir, upstream, fork };
}

/** Our repository standing on upstream v1.0.0, with shorthands to sync and to verify. */
export async function accepted(t, files = {}) {
  const repos = buildRepositories(t);
  const commit = repos.upstream.release("v1.0.0", {
    [SERVER]: serverSource({}),
    "a/b__c.ts": "export const one = 1;\n",
    "a/b/c.ts": "export const two = 2;\n",
    ...files,
  });
  const { fork, upstream } = repos;
  const sync = (tag, sha, more) =>
    candidate.sync(fork.git, { upstream: upstream.git, tag, commit: sha, ...more });
  const first = await sync("v1.0.0", commit);
  fork.promote(first.name);
  const staged = () => verifyTree(fork.git, fork.git.snapshot({ staged: true })).problems;
  const working = () => verifyTree(fork.git, fork.git.snapshot({ staged: false })).problems;
  return { ...repos, first, sync, staged, working };
}
