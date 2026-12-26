# Working on Helmline

Helmline is a fork of T3 Code that is generated, not hand-edited. Before changing anything, find out who owns the file.

| The file is                            | Change it by                                                                                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| listed in `fork/rules/owned-paths.txt` | editing it                                                                                                                                                 |
| anything else                          | a rule in `fork/rules/` (names, pictures, addresses, pruning), then `./fk rebase`; or, for a one-line hook, editing it in place and running `./fk capture` |

A direct edit to any other file without a capture fails `./fk verify`.

## Rules

- Read `docs/fork/ARCHITECTURE.md` first. It is one page. `./fk gate` enforces the limits: 400 lines a file, 80 a function, 300 a screen file.
- A feature is a folder. Hooks into upstream's files are one line that calls into ours.
- Only adapter folders import upstream code.
- Nothing personal in this repository: no names, home paths, hostnames, account ids, keys, or screenshots of real projects. Commits use the no-reply address.
- Run the app only through `./fk run`, which gives it a temporary home. The person's own data folders, credentials and keychain are never read.
- Upstream's own instructions are kept as reading in `docs/upstream/`. They describe upstream's repository, services and release process, not ours.

## Checks

```sh
node --test 'fork/tool/test/*.test.mjs'
./fk gate
./fk verify --staged
```

`vp run check` and `vp test run <path>` cover the app itself, as in `docs/operations/00_development.md`.

Here, run only what covers your change. The whole suites, the type check and the builds belong on GitHub, where they are free and take no computer of ours:

```sh
git push origin "refs/tags/base/$(sed -n 's/^digest: \(.\{16\}\).*/\1/p' fork/UPSTREAM)" <branch>   # Check fails without the tag
gh workflow run Check --ref <branch>         # every suite, on six machines, about ten minutes
gh workflow run "Mac app" --ref <branch>     # unsigned
gh workflow run "iPhone app" --ref <branch>
```

A push to `main` starts Check, and the iPhone build when the phone's code changed.
