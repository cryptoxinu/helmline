// How much of upstream's code our rules reach into. Each edit is a place where a new release can stop
// `./fk sync`; the hand patches beside them are counted by `git/patches.mjs`.

const FEATURES = "features";

const filesOf = (edit) => (edit.options ?? [edit]).map(({ file }) => file);

/**
 * @param editsByFile `{ [rule file]: edits }`, from `fork/rules/index.mjs`
 * @param kinds `{ [kind]: [rule files] }`; a rule file that is in none is a feature
 * @returns `[{ rules, kind, edits, files }]`, where `files` are the upstream files as a set
 */
export function countHooks(editsByFile, kinds) {
  const known = Object.values(kinds).flat();
  const gone = known.filter((rules) => !Object.hasOwn(editsByFile, rules));
  if (gone.length > 0) throw new Error(`budget.json names rule files without edits: ${gone}`);
  const kindOf = (rules) =>
    Object.keys(kinds).find((kind) => kinds[kind].includes(rules)) ?? FEATURES;
  return Object.entries(editsByFile).map(([rules, edits]) => ({
    rules,
    kind: kindOf(rules),
    edits: edits.length,
    files: new Set(edits.flatMap(filesOf)),
  }));
}

/**
 * What a commit's rules are held against: its own budget, but no more than `own`, the budget of the folder
 * that judges it. A commit can lower the ceiling, not raise it or move a feature out from under it.
 */
export function strictest(judged, own) {
  const kinds = Object.entries(judged.kinds).map(([kind, rules]) => [
    kind,
    rules.filter((name) => own.kinds[kind]?.includes(name)),
  ]);
  return {
    kinds: Object.fromEntries(kinds),
    maxEdits: Math.min(judged.maxEdits, own.maxEdits),
    maxFiles: Math.min(judged.maxFiles, own.maxFiles),
  };
}

const total = (counts) => ({
  edits: counts.reduce((sum, { edits }) => sum + edits, 0),
  files: new Set(counts.flatMap(({ files }) => [...files])).size,
});

/** @returns `{ hits, lines }`: what is over the ceiling, and the numbers for a person */
export function checkHooks(editsByFile, { kinds, maxEdits, maxFiles }) {
  const counts = countHooks(editsByFile, kinds);
  const of = (kind) => total(counts.filter((count) => count.kind === kind));
  const show = (name, { edits, files }) => `${name}: ${edits} edits in ${files} upstream files`;
  const features = of(FEATURES);
  const hits = [
    ["edits", features.edits, maxEdits],
    ["upstream files", features.files, maxFiles],
  ]
    .filter(([, found, most]) => !(found <= most))
    .map(([what, found, most]) => ({
      file: "fork/gates/budget.json",
      line: 0,
      rule: "hooks",
      text: `the rules for features have ${found} ${what}, ${most} at most`,
    }));
  const each = counts
    .filter(({ kind }) => kind === FEATURES)
    .toSorted((a, b) => b.edits - a.edits)
    .map(({ rules, edits, files }) => `  ${rules}.mjs ${edits} in ${files.size}`);
  const others = Object.keys(kinds).map((kind) => show(kind, of(kind)));
  const lines = [`${show(FEATURES, features)} (at most ${maxEdits} in ${maxFiles})`, ...each];
  return { hits, lines: [...lines, ...others, show("all rules", total(counts))] };
}
