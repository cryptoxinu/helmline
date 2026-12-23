// Compares our test record with upstream's at the same commit. Ours may fail where upstream fails
// and where `expected-differences.json` gives a reason. A test that no longer runs is a difference.

/** A folder (`infra/`) covers what is below it: tests of parts we leave out, however many. */
const isBelow = (entry, file) => entry.file.endsWith("/") && file.startsWith(entry.file);

const explains = (entry, { kind, file, test, count }) =>
  entry.kind === kind &&
  (isBelow(entry, file) || (entry.file === file && entry.test === test && entry.count === count));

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

/** @param expected entries `{ kind, file, test?, count?, why }`, where `file` may be a folder */
export function compare(baseline, ours, expected) {
  const used = new Set();
  const explained = (difference) =>
    expected.some((entry) => {
      const same = explains(entry, difference);
      if (same) used.add(entry);
      return same;
    });
  const unexplained = differences(baseline, ours).filter((difference) => !explained(difference));
  return { unexplained, unused: expected.filter((entry) => !used.has(entry)) };
}
