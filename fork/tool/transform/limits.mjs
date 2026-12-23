// Upstream caps the length of some displayed strings. A longer name can push one over.
import { matchesAny } from "./paths.mjs";

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

/** Each rule: `{ id, files, find, max }`, where group 1 of `find` is the limited string. */
export function checkLimits(tree, report, rules) {
  const changed = [...report.changed].filter((file) => tree.exists(file));
  for (const rule of rules) {
    for (const file of changed.filter((f) => matchesAny(f, rule.files))) {
      const text = tree.readText(file) ?? "";
      for (const match of text.matchAll(rule.find)) {
        const length = [...match[1]].length;
        if (length <= rule.max) continue;
        const where = `${file}:${lineOf(text, match.index)}`;
        report.fail(
          rule.id,
          `${length} characters after renaming, the limit is ${rule.max}`,
          where,
        );
      }
    }
  }
}
