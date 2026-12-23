// Path patterns and the three owner classes (owned, derived, upstream).
import * as fs from "node:fs";
import * as path from "node:path";

const cache = new Map();

/** `*` stays inside one folder, `**` crosses folders. A pattern ending in `/` covers the folder. */
export function globToRegExp(glob) {
  let re = cache.get(glob);
  if (re) return re;
  const body = glob.endsWith("/") ? `${glob}**` : glob;
  let out = "";
  for (let i = 0; i < body.length; i++) {
    if (body.startsWith("**/", i)) {
      out += "(?:[^/]+/)*";
      i += 2;
    } else if (body.startsWith("**", i)) {
      out += ".*";
      i += 1;
    } else if (body[i] === "*") out += "[^/]*";
    else out += body[i].replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  re = new RegExp(`^${out}$`, "su");
  cache.set(glob, re);
  return re;
}

export const matchesAny = (file, globs) => globs.some((glob) => globToRegExp(glob).test(file));

export const parsePatterns = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));

export const readPatternFile = (file) => parsePatterns(fs.readFileSync(file, "utf8"));

/** `classify(path)` returns "owned", "derived" or "upstream"; a path in two classes throws. */
export function createClassifier({ owned, derived }) {
  return (file) => {
    const isOwned = matchesAny(file, owned);
    const isDerived = matchesAny(file, derived);
    if (isOwned && isDerived) {
      throw new Error(`${file} is listed in both owned-paths.txt and derived.txt; keep one`);
    }
    return isOwned ? "owned" : isDerived ? "derived" : "upstream";
  };
}

export function loadClassifier(forkDir) {
  return createClassifier({
    owned: readPatternFile(path.join(forkDir, "rules/owned-paths.txt")),
    derived: readPatternFile(path.join(forkDir, "rules/derived.txt")),
  });
}
