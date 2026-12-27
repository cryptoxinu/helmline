# Taking what T3 improves

T3 changes about a hundred things a day. All of it comes to us with its releases; [CI.md](CI.md) says how. This page is about the question behind it: where both of us built something for the same problem, whose is better?

## What runs by itself

- **Every morning** `fork-sync` looks for a new release and builds a candidate from it.
- **Every morning** it also holds T3's unreleased work against ours (`./fk ahead`) and writes the result into one issue, "Ahead of the next release": what would not fit yet, which of our early fixes have arrived, and which changes come near one of our features. So a misfit is known days before the release, while it is one place and not ten.

By hand: `./fk ahead <commit or tag> --upstream <clone>`. It changes nothing.

## The register

`fork/features.json` has one entry for each feature of ours: what it does, **why T3 is not enough**, and **when we drop it**. `watch` and `words` say which of T3's changes come near it. A test fails when a folder of ours or a rule file for a feature is in no entry, so nothing is built without an answer to both questions.

## Judging one change

Four answers, in this order:

1. **It comes by itself.** Nearly all of them. Nothing to do.
2. **Theirs replaces ours.** What the entry's `dropWhen` says is now true. Take ours out: the folder, its rules, its entry. When in doubt, theirs: they keep it working, and we do not have to.
3. **Ours stays.** Ours does something that matters and theirs does not. Prove it with a test that passes with ours and fails without it, on the new release. If theirs covers a part, take that part of ours out. Write the new reason into the entry.
4. **Take it early.** Only for a fault that people here run into now: a stuck thread, something lost, a wrong Stop, a crash. See below.

Judge by what each does in the cases that matter, never by whose it is. A feature that nobody can say this about goes.

## Taking a fix early

```
git clone --shared <clone> <scratch> && git -C <scratch> checkout -b take v0.1.18
git -C <scratch> cherry-pick <what we took before, in order> <commit>     # solve a conflict here, once
./fk take <commit> --as <the new commit> --upstream <scratch>
```

It becomes a patch in `fork/taken/`, with T3's own tests. The patches go onto T3's code before any rule of ours, in the order of their numbers. As soon as a release holds the commit, its patch is left out by itself, and `./fk ahead` says to delete it. So a fix taken early never stands in the way of the release that brings it.

`--without packages/provider-pi/` leaves out what nobody here uses.

## At a release

1. `./fk ahead <tag>` on the candidate: repair what does not fit, delete the patches that have arrived.
2. Go through "Theirs or ours" and give each feature with changes one of the answers above.
3. The checks of [CI.md](CI.md), then merge.

## Known for v0.1.19

Read from T3's 460 changes after v0.1.18, on 27 December 2026. `./fk ahead` finds the misfits; these are the ones that fit and still would be wrong. Take a line out once it is done.

- **Comments and excerpts in a handoff** (`f7cea306e02`): theirs, and we have nothing like it. Our `handoff-order` leaves no room for it (`remaining = 0` before `addAttached()`), so call it inside our order and count its text.
- **Automated prompts** (`78d78dc924c`): keep our order, and use their `automatedPrompt` mark instead of our reading of the text.
- **A Claude thread that ended on a blocked action** (`033208fda1d`, `2bcb86d7615`): theirs. Our Home would show the new status as "Working" and the push would say "Finished". Use `hasUnseenPermissionDenial` in `packages/fork-core/src/adapters/threads.ts` and `latestRunPermissionDenied` in `apps/server/src/fork/push/adapters/telling.ts`, with a test for each.
- **Silent scheduled checks** (`d09f6fbf2c8`): `finishedAt` in the same adapter should use `lastResultAt` when the run was quiet.
- **Sizes of what agents are told**: measure `agentContextBudget.json` again.
- **Database**: migrations 186 to 190. Going back needs the copy that `apps/server/src/fork/backup` makes.
