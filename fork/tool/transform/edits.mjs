// Edits to one file: `anchored`, `critical` and `anyOf`. They run on upstream's own text,
// before any literal replacement, so a rule shows exactly what upstream wrote.

const countOf = (text, needle) => text.split(needle).length - 1;

function countMatches(text, find) {
  if (typeof find === "string") return countOf(text, find);
  return [...text.matchAll(new RegExp(find.source, withGlobal(find.flags)))].length;
}

const withGlobal = (flags) => (flags.includes("g") ? flags : `${flags}g`);

function substitute(text, find, to) {
  return typeof find === "string"
    ? text.split(find).join(to)
    : text.replace(new RegExp(find.source, withGlobal(find.flags)), to);
}

/** Why an edit does not apply here, or undefined when it does. */
function mismatch(tree, edit) {
  if (!tree.exists(edit.file)) return "file missing";
  const text = tree.readText(edit.file);
  if (text === undefined) return "not a text file";
  const find = edit.before ?? edit.find;
  const found = countMatches(text, find);
  const sites = edit.sites ?? 1;
  return found === sites ? undefined : `expected ${sites} site(s), found ${found}`;
}

function apply(tree, report, id, edit) {
  const text = tree.readText(edit.file);
  tree.write(edit.file, substitute(text, edit.before ?? edit.find, edit.after ?? edit.to));
  report.changed.add(edit.file);
  report.hit(id, edit.sites ?? 1);
}

const KINDS = {
  anchored(tree, report, rule) {
    const reason = mismatch(tree, rule);
    if (reason) report.fail(rule.id, reason, rule.file);
    else apply(tree, report, rule.id, rule);
  },

  /** Exact text before and after, with the number of sites. No pattern is allowed. */
  critical(tree, report, rule) {
    if (typeof rule.before !== "string" || typeof rule.after !== "string" || !rule.sites) {
      report.fail(rule.id, "a critical rule needs `before`, `after` and `sites`", rule.file);
      return;
    }
    KINDS.anchored(tree, report, rule);
  },

  anyOf(tree, report, rule) {
    const matching = rule.options.filter((option) => mismatch(tree, option) === undefined);
    if (matching.length !== 1) {
      const reason = `exactly one alternative must match, ${matching.length} did`;
      report.fail(rule.id, reason, rule.options.map((o) => o.file).join(", "));
      return;
    }
    apply(tree, report, rule.id, matching[0]);
  },
};

export function applyEdits(tree, report, edits) {
  for (const rule of edits) {
    const kind = KINDS[rule.kind];
    if (kind) kind(tree, report, rule);
    else report.fail(rule.id, `unknown rule kind "${rule.kind}"`);
  }
}
