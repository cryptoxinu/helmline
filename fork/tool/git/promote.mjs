// `promote`: the only command that moves `main`, and only forward.
import { verifyTree } from "./verify.mjs";

const MAIN = "refs/heads/main";

function requireNotCheckedOut(git) {
  const blocks = git.text(["worktree", "list", "--porcelain"]).split("\n\n");
  const found = blocks.find((block) => block.split("\n").includes(`branch ${MAIN}`));
  if (!found) return;
  const folder = found.split("\n")[0].replace(/^worktree /, "");
  throw new Error(`main is checked out in ${folder}; first run: git -C ${folder} switch --detach`);
}

/**
 * Moves `main` to a candidate: only from exactly `expect`, only forward, only after `check` passed
 * on that commit. It changes the branch and no files, so `main` must not be checked out anywhere:
 * then one atomic update is the whole promotion and nothing can be half done.
 */
export function promote(git, { candidate, expect, check = () => [] }) {
  git.requireDirect(MAIN);
  requireNotCheckedOut(git);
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
  requireNotCheckedOut(git);
  git.moveRef(MAIN, { from: current, to: target });
  return target;
}
