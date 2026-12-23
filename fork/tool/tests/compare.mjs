// Compares our test record with upstream's at the same commit. Ours may fail where upstream fails
// and where `expected-differences.json` gives a reason. A test that no longer runs is a difference.

const matches = (entry, kind, file) => entry.kind === kind && entry.file === file;

/** `[{ kind: "failed" | "missing", file, test?, count? }]` */
export function differences(baseline, ours) {
  const found = [];
  for (const [file, { failed = [] }] of Object.entries(ours)) {
    const known = new Set(baseline[file]?.failed);
    for (const test of failed) if (!known.has(test)) found.push({ kind: "failed", file, test });
  }
  for (const [file, { ran }] of Object.entries(baseline)) {
    const count = ran - (ours[file]?.ran ?? 0);
    if (count > 0) found.push({ kind: "missing", file, count });
  }
  return found;
}

/** @param expected entries `{ kind, file, test?, count?, why }` */
export function compare(baseline, ours, expected) {
  const used = new Set();
  const explained = (difference) =>
    expected.some((entry) => {
      const same =
        matches(entry, difference.kind, difference.file) &&
        entry.test === difference.test &&
        entry.count === difference.count;
      if (same) used.add(entry);
      return same;
    });
  const unexplained = differences(baseline, ours).filter((difference) => !explained(difference));
  return { unexplained, unused: expected.filter((entry) => !used.has(entry)) };
}
