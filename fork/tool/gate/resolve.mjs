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

function resolvePackage(paths, packages, specifier) {
  const parts = specifier.split("/");
  const name = parts.slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
  const found = packages.get(name);
  if (!found) return undefined;
  const rest = specifier.slice(name.length);
  const exports = found.json.exports;
  const target =
    typeof exports === "string" || exports?.import ? !rest && exports : exports?.[`.${rest}`];
  const picked = pickExport(target) ?? (rest ? `.${rest}` : (found.json.main ?? "./src/index.ts"));
  const base = path.posix.join(found.dir, picked);
  return resolveFile(paths, base) ?? base;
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
    const file = resolvePackage(paths, packages, specifier);
    return file ? { kind: "file", path: file } : { kind: "outside", name: specifier };
  };
}
