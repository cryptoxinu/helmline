// The two commands about upstream's work that is not released yet; see `docs/fork/UPDATES.md`.
import * as fs from "node:fs";
import * as path from "node:path";
import { commitsBetween, nearOurs, report } from "./ahead.mjs";
import { fit } from "./git/candidate.mjs";
import { readPin } from "./git/pin.mjs";
import { take, takenIn } from "./git/take.mjs";
import { DirTree } from "./transform/tree.mjs";

export const updates = ({ git, repo, fork, parse, upstreamFrom }) => ({
  ahead: {
    help: "[<rev>] [--upstream <folder>]   what upstream wrote since our release, held against ours",
    async run(argv) {
      const { values, positionals } = parse(argv, ["upstream"]);
      const upstream = upstreamFrom(values.upstream);
      const to = upstream.commitOf(positionals[0] ?? "HEAD");
      if (!to) throw new Error(`no commit at ${positionals[0]}`);
      const { tag: from, commit } = readPin(git, git.entries(git.snapshot({ staged: false })));
      const features = JSON.parse(fs.readFileSync(path.join(fork, "features.json"), "utf8"));
      const commits = commitsBetween(upstream, commit, to);
      const near = nearOurs(features, { commits, files: [...upstream.entries(to).keys()] });
      const { stops, arrived } = await fit(git, { upstream, commit: to });
      process.stdout.write(report({ from, to, commits, near, stops, arrived }));
      return 0;
    },
  },

  take: {
    help: "<commit> [--as <commit>] [--without <patterns>] [--upstream <folder>]   carry a fix of upstream's",
    run(argv) {
      const { values, positionals } = parse(argv, ["as", "without", "upstream"]);
      if (!positionals[0]) throw new Error("take needs upstream's commit");
      const upstream = upstreamFrom(values.upstream);
      const taken = takenIn(git.entries(git.snapshot({ staged: false })));
      const without = values.without?.split(",");
      const { file, text } = take(upstream, {
        hash: positionals[0],
        as: values.as,
        taken,
        without,
      });
      new DirTree(repo).write(file, text);
      console.log(`${file}\nNow commit it and run ./fk rebase.`);
      return 0;
    },
  },
});
