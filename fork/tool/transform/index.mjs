// Turns a clean upstream tree plus `fork/` into our base tree. Same input, same bytes.
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { applyCatalogs, collectContexts } from "./catalogs.mjs";
import { applyEdits } from "./edits.mjs";
import { formatFiles } from "./format.mjs";
import { checkLimits } from "./limits.mjs";
import { applyLiterals, checkMinimums } from "./literals.mjs";
import { loadClassifier, matchesAny } from "./paths.mjs";
import { Report } from "./report.mjs";
import * as structure from "./structure.mjs";
import { applyTaken } from "./taken.mjs";
import { DirTree } from "./tree.mjs";

const EMPTY_RULES = {
  edits: [],
  jsonSet: [],
  literals: [],
  scope: { include: [], exclude: [] },
  catalogs: [],
  joins: [],
  drops: [],
  relocate: [],
  prune: [],
  replace: [],
  limits: [],
};

/** `fork/rules/index.mjs` exports a function from the identity to a rule set. */
export async function loadRules(forkDir) {
  const identity = JSON.parse(fs.readFileSync(path.join(forkDir, "identity.json"), "utf8"));
  const module = await import(pathToFileURL(path.join(forkDir, "rules/index.mjs")).href);
  return { ...EMPTY_RULES, ...module.default(identity) };
}

/** Upstream must not hold a file at a path we own, unless a rule moves or removes it. */
function checkOwnedPaths(tree, report, classify) {
  for (const file of tree.list()) {
    try {
      if (classify(file) === "owned") {
        report.fail("paths", "upstream has a file at a path we own; prune or relocate it", file);
      }
    } catch (error) {
      report.fail("paths", error.message, file);
    }
  }
}

function renameAndTranslate(tree, report, rules, replaced) {
  // A rule limited to some files reaches the catalogs only when it names them.
  const onCatalogs = ({ files }) =>
    !files || rules.catalogs.some((dir) => matchesAny(`${dir}/en.json`, files));
  const isCatalog = (file) => rules.catalogs.some((dir) => file.startsWith(`${dir}/`));
  // Contexts are read before renaming: the old keys were made from the old text.
  const contexts = rules.catalogs.length
    ? collectContexts(
        tree,
        tree.list().filter((f) => matchesAny(f, rules.scope.include)),
      )
    : [];
  applyLiterals(tree, report, {
    literals: rules.literals,
    scope: rules.scope,
    skip: (file) => isCatalog(file) || replaced.has(file),
  });
  applyCatalogs(tree, report, {
    directories: rules.catalogs,
    literals: rules.literals.filter(onCatalogs),
    contexts,
    joins: rules.joins,
    drops: rules.drops,
  });
  checkMinimums(report, rules.literals);
}

/**
 * @param root the tree, changed in place
 * @param forkDir the `fork/` folder with identity and rules
 * @param formatter see format.mjs
 * @param arrived upstream commits in the tree whose patches in `fork/taken` are no longer needed
 */
export async function transform({ root, forkDir, formatter, arrived = new Set() }) {
  const report = new Report();
  const tree = new DirTree(root);
  const rules = await loadRules(forkDir);
  applyTaken(tree, report, { forkDir, arrived });
  const replace = structure.checkReplaceTargets(tree, report, rules.replace);
  applyEdits(tree, report, rules.edits);
  structure.applyJsonSet(tree, report, rules.jsonSet);
  structure.applyRelocate(tree, report, rules.relocate);
  structure.applyPrune(tree, report, rules.prune);
  renameAndTranslate(tree, report, rules, new Set(replace.map((rule) => rule.file)));
  structure.applyReplace(tree, report, replace, path.join(forkDir, "rules/files"));
  checkOwnedPaths(tree, report, loadClassifier(forkDir));
  formatFiles(tree, report, { formatter, files: [...report.changed].sort() });
  checkLimits(tree, report, rules.limits);
  return report;
}
