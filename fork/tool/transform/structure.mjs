// Rules that change which files exist: `prune`, `relocate`, `replace`; and `jsonSet`.
import * as fs from "node:fs";
import * as path from "node:path";
import { matchesAny } from "./paths.mjs";
import { sha256 } from "./tree.mjs";

export function applyJsonSet(tree, report, rules) {
  for (const rule of rules) {
    if (!tree.exists(rule.file)) {
      report.fail(rule.id, "file missing", rule.file);
      continue;
    }
    const json = JSON.parse(tree.readText(rule.file));
    const parent = rule.path.slice(0, -1).reduce((node, key) => node?.[key], json);
    const key = rule.path.at(-1);
    if (parent === null || typeof parent !== "object") {
      report.fail(rule.id, `no object at ${rule.path.slice(0, -1).join(".")}`, rule.file);
      continue;
    }
    if ("expect" in rule && JSON.stringify(parent[key]) !== JSON.stringify(rule.expect)) {
      report.fail(rule.id, `upstream's value of ${rule.path.join(".")} changed`, rule.file);
      continue;
    }
    if (rule.remove) delete parent[key];
    else parent[key] = rule.value;
    tree.write(rule.file, `${JSON.stringify(json, null, 2)}\n`);
    report.changed.add(rule.file);
    report.hit(rule.id, 1);
  }
}

/** A relocation moves one file, or every file matching a pattern through `to(file)`. */
export function applyRelocate(tree, report, rules) {
  for (const rule of rules) {
    const sources = tree.list().filter((file) => matchesAny(file, [rule.from]));
    if (sources.length === 0) report.fail(rule.id, `nothing matches ${rule.from}`);
    for (const from of sources) {
      const to = typeof rule.to === "function" ? rule.to(from) : rule.to;
      if (tree.exists(to)) {
        report.fail(rule.id, `target already exists: ${to}`, from);
        continue;
      }
      tree.move(from, to);
      report.changed.delete(from);
      report.changed.add(to);
      report.hit(rule.id, 1);
    }
  }
}

export function applyPrune(tree, report, patterns) {
  const files = tree.list();
  for (const pattern of patterns) {
    const matching = files.filter((file) => matchesAny(file, [pattern]));
    if (matching.length === 0) report.fail("prune", `nothing to prune at ${pattern}`);
    for (const file of matching) {
      tree.remove(file);
      report.changed.delete(file);
    }
    report.hit(`prune ${pattern}`, matching.length);
  }
}

/**
 * Hashes upstream's version before any rule touches it, so a later upstream change is reported.
 * Returns the rules that can run, each with the hash it found.
 */
export function checkReplaceTargets(tree, report, rules) {
  return rules.flatMap((rule) => {
    if (!tree.exists(rule.file)) {
      report.fail("replace", "upstream no longer has this file", rule.file);
      return [];
    }
    if (tree.isSymlink(rule.file)) {
      report.fail("replace", "upstream's file is a symlink; replace what it points to", rule.file);
      return [];
    }
    const found = sha256(tree.read(rule.file));
    if (rule.preimage !== found) {
      report.notice("replace", `upstream changed the file we replace (now ${found})`, rule.file);
    }
    return [{ ...rule, found }];
  });
}

export function applyReplace(tree, report, rules, filesDir) {
  for (const rule of rules) {
    if (!tree.exists(rule.file) || sha256(tree.read(rule.file)) !== rule.found) {
      report.fail("replace", "another rule also moves, removes or edits this file", rule.file);
      continue;
    }
    const source = path.join(filesDir, rule.with ?? rule.file);
    if (!fs.existsSync(source)) {
      report.fail(
        "replace",
        `no replacement at fork/rules/files/${rule.with ?? rule.file}`,
        rule.file,
      );
      continue;
    }
    tree.write(rule.file, fs.readFileSync(source));
    report.changed.add(rule.file);
    report.hit("replace", 1);
  }
}
