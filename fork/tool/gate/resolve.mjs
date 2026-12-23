// Turns an import into a file of the tree, an upstream package, or an outside package.
import * as path from "node:path";
import { isBuiltin } from "node:module";

const ENDINGS = ["", ".ts", ".tsx", ".mts", ".mjs", ".js", ".jsx", "/index.ts", "/index.tsx"];

function resolveFile(paths, base) {
  const swapped = base.replace(/\.js(x?)$/, ".ts$1");
  for (const candidate of [base, swapped]) {
    for (const ending of ENDINGS) {
      if (paths.has(candidate + ending)) return candidate + ending;
    }
  }
  return undefined;
}

/** The names and `exports` of the packages in the tree. */
function readPackages(files) {
  const packages = new Map();
  for (const file of files) {
    if (path.posix.basename(file.path) !== "package.json") continue;
    let json;
    try {
      json = JSON.parse(file.data.toString("utf8"));
    } catch {
      continue; // Not a package: upstream keeps broken ones as test data.
    }
    if (json.name) packages.set(json.name, { dir: path.posix.dirname(file.path), json });
  }
  return packages;
}

const pickExport = (value) =>
  typeof value === "string"
    ? value
    : value && pickExport(value.import ?? value.default ?? value.types);

/** The target of `subpath` in a package's `exports`; `./*` patterns fill in what `*` matched. */
function exportTarget(exports, subpath) {
  if (subpath in exports) return pickExport(exports[subpath]);
  for (const [pattern, value] of Object.entries(exports)) {
    const [before, after] = pattern.split("*");
    if (after === undefined || subpath.length < before.length + after.length) continue;
    if (!subpath.startsWith(before) || !subpath.endsWith(after)) continue;
    const filled = subpath.slice(before.length, subpath.length - after.length);
    return pickExport(value)?.replaceAll("*", filled);
  }
  return undefined;
}

/** `{ file }` of a package in the tree, `{ base }` when it names no file, undefined when outside. */
function resolvePackage(paths, packages, specifier) {
  const parts = specifier.split("/");
  const name = parts.slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
  const found = packages.get(name);
  if (!found) return undefined;
  const subpath = `.${specifier.slice(name.length)}`;
  let { exports } = found.json;
  if (typeof exports === "string" || (exports && !Object.keys(exports)[0]?.startsWith("."))) {
    exports = { ".": exports };
  }
  const fallback = subpath === "." ? (found.json.main ?? "./src/index.ts") : subpath;
  const target = exports ? exportTarget(exports, subpath) : fallback;
  if (!target) return { base: specifier };
  const base = path.posix.join(found.dir, target);
  return { base, file: resolveFile(paths, base) };
}

/** Returns `resolve(from, specifier)` giving `{ kind: "file" | "builtin" | "outside" | "missing" }`. */
export function createResolver(files, aliases) {
  const paths = new Set(files.map((file) => file.path));
  const packages = readPackages(files);
  return (from, specifier) => {
    if (isBuiltin(specifier)) return { kind: "builtin", name: specifier.replace(/^node:/, "") };
    const alias = aliases.find((a) => from.startsWith(a.in) && specifier.startsWith(a.prefix));
    let base;
    if (specifier.startsWith(".")) base = path.posix.join(path.posix.dirname(from), specifier);
    else if (alias) base = alias.to + specifier.slice(alias.prefix.length);
    if (base !== undefined) {
      const file = resolveFile(paths, base);
      return file ? { kind: "file", path: file } : { kind: "missing", path: base };
    }
    const found = resolvePackage(paths, packages, specifier);
    if (!found) return { kind: "outside", name: specifier };
    if (found.file) return { kind: "file", path: found.file };
    return { kind: "missing", path: found.base };
  };
}
