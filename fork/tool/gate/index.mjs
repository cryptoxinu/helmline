// `./fk gate`: reads the final tree and reports what must not be in it.
import * as fs from "node:fs";
import * as path from "node:path";
import { loadClassifier, readPatternFile } from "../transform/paths.mjs";
import { checkArchitecture } from "./architecture.mjs";
import { checkVendor } from "./vendor.mjs";

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function artworkHashes(forkDir) {
  const hashes = new Set(readPatternFile(path.join(forkDir, "gates/upstream-art.sha256")));
  if (hashes.size === 0) throw new Error("upstream-art.sha256 lists nothing; it cannot be empty");
  return hashes;
}

/** The gate's own rules come from `forkDir`, never from the files being judged. */
export function gate(files, { forkDir, linter }) {
  const vendor = checkVendor(
    files,
    readJson(path.join(forkDir, "gates/vendor.json")),
    artworkHashes(forkDir),
  );
  const architecture = checkArchitecture(files, {
    classify: loadClassifier(forkDir),
    layers: readJson(path.join(forkDir, "gates/layers.json")),
    linter,
  });
  return { hits: [...vendor.hits, ...architecture], unusedAllowances: vendor.unused };
}

export function formatHits(hits) {
  return hits.map((hit) => {
    const where = hit.line > 0 ? `${hit.file}:${hit.line}` : hit.file;
    return `${where}  [${hit.rule}]  ${hit.text}`;
  });
}
