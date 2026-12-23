// `promote`: the only command that moves `main`, and only forward.
import { verifyTree } from "./verify.mjs";

const MAIN = "refs/heads/main";

function worktreeOnMain(git) {
  const blocks = git.text(["worktree", "list", "--porcelain"]).split("\n\n");
  const found = blocks.find((block) => block.split("\n").includes(`branch ${MAIN}`));
  return found?.split("\n")[0].replace(/^worktree /, "");
}

/**
 * Git's own fast-forward: it updates the files first and the branch last, and refuses to touch
 * an untracked or ignored file. Interrupted, `main` is still where it was.
 */
function fastForward(checkout, target) {
  if (checkout.text(["status", "--porcelain", "--untracked-files=all"]))
    throw new Error(`${checkout.directory} has uncommitted changes`);
  const env = { GIT_ATTR_SOURCE: undefined };
  checkout.bytes(["merge", "-q", "--ff-only", "--no-overwrite-ignore", target], { env });
}

/**
 * Moves `main` to a candidate: only from exactly `expect`, only forward, only after `check` passed
 * on that commit. A folder that has `main` checked out must be clean and is updated too.
 */
export function promote(git, { candidate, expect, check = () => [] }) {
  git.requireDirect(MAIN);
  const target = git.commitOf(candidate);
  if (!target) throw new Error(`no commit called ${candidate}`);
  const expected = git.commitOf(expect);
  const current = git.commitOf(MAIN);
  if (!expected || expected !== current) throw new Error(`main is at ${current}, not at ${expect}`);
  if (!git.succeeds(["merge-base", "--is-ancestor", current, target])) {
    throw new Error(`${candidate} does not descend from main; rebuild it on the new tip`);
  }
  const problems = [...verifyTree(git, target).problems.map((p) => p.join(": ")), ...check(target)];
  if (problems.length > 0) throw new Error(`the candidate fails:\n  ${problems.join("\n  ")}`);
  const folder = worktreeOnMain(git);
  if (folder) fastForward(new git.constructor(folder), target);
  else git.moveRef(MAIN, { from: current, to: target });
  if (git.commitOf(MAIN) !== target) throw new Error("main moved at the same time; look at it");
  return target;
}
