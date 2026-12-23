// What an upstream release costs us, measured on releases that already happened: today's rules and
// hooks are tried on each of them, and whatever does not fit would have needed a repair.
import { withTransformed } from "./base.mjs";
import { PATCH_DIR } from "./patches.mjs";

/** One line per rule: many sites of one rule are one repair. */
function byRule(records) {
  const rules = new Map();
  for (const { rule, reason, file } of records) {
    if (!rules.has(rule)) rules.set(rule, { rule, reason, files: [] });
    if (file) rules.get(rule).files.push(file);
  }
  return [...rules.values()];
}

/** @param tags releases in `upstream`, any order @returns one record per release */
export async function replay(git, { upstream, tags }) {
  const entries = git.entries(git.snapshot({ staged: false }));
  const hooks = [...entries.keys()].filter((file) => file.startsWith(PATCH_DIR)).length;
  if (hooks > 0) throw new Error("replay does not try hooks yet; WP-09 adds the first ones");
  const releases = [];
  for (const tag of tags) {
    const commit = upstream.text(["rev-parse", "--verify", `refs/tags/${tag}^{commit}`]).trim();
    releases.push(
      await withTransformed({ git, upstream, commit, entries }, (_root, report) => ({
        tag,
        commit,
        filesChanged: report.changed.size,
        rulesToRepair: byRule(report.failures),
        picturesChangedByUpstream: report.notices.filter((n) => n.rule === "replace").length,
      })),
    );
  }
  return { hooks, releases };
}
