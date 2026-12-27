# CI

Everything runs on GitHub's free runners for public repositories. No workflow uses a secret, so in a fork they run as they are once you switch Actions on.

| Workflow        | Starts                                                         | What it does                                                                                                                                                                                                                                                                                                     |
| --------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fork-check`    | every push to `main` and every pull request                    | The tree is exactly what the rules make; no personal details or keys; format, lint, types and texts; every test suite, judged against upstream's own results                                                                                                                                                     |
| `fork-sync`     | every morning, or by hand with a tag                           | Looks for a new stable upstream release. For one, builds `candidate/<tag>`, opens a pull request and starts `fork-baseline` on it. When a rule no longer fits, opens an issue with the list instead. Also holds unreleased work against ours in the issue "Ahead of the next release" ([UPDATES.md](UPDATES.md)) |
| `fork-baseline` | from `fork-sync`, or by hand                                   | Runs upstream's own tests at the pinned release, commits the record to `fork/reports/` and starts `fork-check`                                                                                                                                                                                                   |
| `fork-mac`      | by hand, or for a `v*` tag                                     | Runs our server tests on a Mac, then builds the unsigned app and keeps it for two weeks: `mac-arm64` is the zip, `mac-arm64-dmg` the disk image                                                                                                                                                                  |
| `fork-ios`      | every Monday, by hand, and when its own parts change on `main` | Builds the iPhone app and keeps it as an archive for a month. It is not signed; `./fk testflight` on the Mac does that. An archive takes over what earlier builds compiled, except on Mondays. By hand it can also build the app for the simulator, in demo mode                                                 |
| `fork-radar`    | every Monday, or by hand                                       | Lists what other tools released that week in one issue and closes last week's                                                                                                                                                                                                                                    |
| `fork-models`   | twice a day, or by hand                                        | Takes over upstream's list of models when it is newer; running apps read ours                                                                                                                                                                                                                                    |

## Taking an upstream release

1. `fork-sync` opens "Upstream vX.Y.Z". Wait for its checks.
2. Green: merge it. That is the whole job for a release that our rules still fit. When the release changed packages, themes or routes, the install step fails first: run `./fk regen --derived` on the candidate's branch, look at the packages it lists, and commit.
3. An issue "needs a rule repair" instead: each line names the rule and the text it no longer finds. Repair the rule on `main` as DEVELOPING.md describes, then run `fork-sync` again with the tag.
4. `fork-check` shows a test that fails here and passes upstream: fix the rule or the patch on the candidate's branch.

Upstream releases about once a week, and a release left lying makes the next one harder: of 160 rules, about ten need a repair after a week. So take each one within a few days, or decide to skip it and say so in the issue. An agent can do steps 3 and 4. A person merges, after looking at two things that a green check does not prove:

- `apps/server/src/orchestration-v2/Orchestrator.ts`: our patch changes a decision there, not only a call. Read the lines around it in the new release.
- `fork/rules/egress.mjs` and `privacy.mjs`: did the release add something that reports home? `./fk egress` starts the app and lists every host it asks for.

The Mac app copies its database before it changes it, so a release that turns out bad can be [undone](RUNNING.md#going-back). Keep the app you replace until the new one has worked for a few days.

`fork/tool/test/workflows.test.mjs` holds the safety rules: actions pinned to a commit, read-only by default, write access only for `fork-sync`, `fork-baseline`, `fork-models` and `fork-radar`, no secrets, and no outside text inside a script.
