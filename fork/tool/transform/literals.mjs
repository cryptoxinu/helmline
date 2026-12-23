// Ordered replacements over every text file in scope, each with a minimum hit count.
import { matchesAny } from "./paths.mjs";

export const replaceLiterals = (text, literals, onHit = () => {}) =>
  literals.reduce((current, rule) => {
    const count = current.match(rule.find)?.length ?? 0;
    if (count === 0) return current;
    onHit(rule.id, count);
    return current.replace(rule.find, rule.to);
  }, text);

export function applyLiterals(tree, report, { literals, scope, skip }) {
  for (const rule of literals) {
    if (!rule.find.global) report.fail(rule.id, "a literal rule needs the `g` flag");
  }
  for (const file of tree.list()) {
    if (skip(file)) continue;
    if (!matchesAny(file, scope.include) || matchesAny(file, scope.exclude)) continue;
    const before = tree.readText(file);
    if (before === undefined) continue;
    const after = replaceLiterals(before, literals, (id, count) => report.hit(id, count));
    if (after === before) continue;
    tree.write(file, after);
    report.changed.add(file);
  }
}

/** Runs after the catalogs too, because most displayed text lives there. */
export function checkMinimums(report, literals) {
  for (const rule of literals) {
    const hits = report.hits[rule.id] ?? 0;
    if (hits < rule.min) report.fail(rule.id, `${hits} hits, expected at least ${rule.min}`);
  }
}
