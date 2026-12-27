// `./fk take`: writes one of upstream's commits as a patch into `fork/taken/`.
import { matchesAny } from "../transform/paths.mjs";
import { parseTaken } from "../transform/taken.mjs";

export const TAKEN_DIR = "fork/taken/";
const HASH = 11;
const DIFF = ["diff-tree", "-p", "--full-index", "--binary", "--no-renames", "--no-color", "-r"];

export const takenIn = (entries) =>
  parseTaken(
    [...entries.keys()]
      .filter((file) => file.startsWith(TAKEN_DIR))
      .map((file) => file.slice(TAKEN_DIR.length)),
  );

/** @returns the commits of `taken` that upstream's `commit` already holds */
export function arrivedIn(upstream, commit, taken) {
  const holds = (hash) =>
    upstream.commitOf(hash) && upstream.succeeds(["merge-base", "--is-ancestor", hash, commit]);
  return new Set(taken.map((patch) => patch.commit).filter(holds));
}

/**
 * @param as the same change on top of our release, when it does not apply there word for word
 * @param without globs of upstream files to leave out, such as another provider's
 * @returns `{ file, text }` of the patch
 */
export function take(upstream, { hash, as = hash, taken, without = [] }) {
  const commit = upstream.commitOf(hash);
  if (!commit) throw new Error(`upstream has no commit ${hash}; fetch it first`);
  const short = commit.slice(0, HASH);
  if (taken.some((patch) => patch.commit === short)) throw new Error(`${short} is already taken`);
  const change = upstream.commitOf(as);
  if (!change) throw new Error(`the clone has no commit ${as}`);
  const files = upstream
    .text(["diff-tree", "--no-commit-id", "--name-only", "--no-renames", "-r", change])
    .split("\n")
    .filter((file) => file && !matchesAny(file, without));
  if (files.length === 0) throw new Error(`${short}: nothing is left to take`);
  const paths = files.map((file) => `:(literal)${file}`);
  const diff = upstream.bytes([...DIFF, `${change}^`, change, "--", ...paths]);
  const last = Number.parseInt(taken.at(-1)?.name ?? "0", 10);
  const order = String(last + 1).padStart(2, "0");
  return { file: `${TAKEN_DIR}${order}-${short}.patch`, text: diff };
}
