# Developing Helmline

You need the Node version in `package.json` (`engines`), or a newer one, and its pnpm version (`packageManager`) on your PATH.

```
./fk setup                 # the pinned formatter and linter, once
./fk install               # dependencies, exactly as locked
./fk run node_modules/.bin/vp run dev     # server and web app; the address is printed
```

`./fk run` gives every command a temporary home and an environment without your credentials, and deletes that home when the command ends. So a program that looks for its files in the usual places does not find yours: not your logins, projects or an installed copy of the app. It is not a sandbox: the command runs as you and can open any path it is given. Downloads are kept in `~/.cache/fork-tool` and reused.

## Changing something

Who owns the file decides how it is changed.

| You want to                            | You do                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Write a feature                        | Create files in our own folders (`fork/rules/owned-paths.txt`) and commit them                   |
| Call it from an upstream file          | Edit that file in place, one import and one call, then `./fk capture`                            |
| Change a name, an address or a default | Edit `fork/rules/`, commit, then `./fk rebase --upstream <clone>`                                |
| Replace or leave out an upstream file  | The same, with a `replace` or `prune` rule                                                       |
| Add a dependency or a package          | Add it to one of our packages, then `./fk regen --derived`                                       |
| Take a new upstream release            | `./fk sync <tag> <commit> --upstream <clone>`; it stops and lists every rule that no longer fits |

`<clone>` is a plain clone of upstream. It is only read.

## Before a commit

```
./fk verify --staged                                          # the tree is what the rules and patches make
./fk gate                                                     # no upstream name, key or address; file sizes; import direction
node --test 'fork/tool/test/*.test.mjs'                       # after a change to the tool
./fk run node_modules/.bin/effect-tsgo vp check               # format, lint and types of the whole tree
./fk run node scripts/i18n-check.ts                           # after a change to a text or a name
```

## Tests

`./fk tests` runs every suite the way upstream's CI does, side by side, and runs files that failed once more when the machine is quiet. `--suite <name>` limits it: `server-1` to `server-8`, `desktop`, `mobile`, `mobile-nitro`, `web-unit`, `web-browser`, `client-runtime`, `root`. The browser suite needs its browser once:

```
./fk run node apps/web/node_modules/playwright/cli.js install --only-shell chromium
```

Some of upstream's tests fail on some machines, so ours are compared with upstream's own at the same commit:

```
./fk tests --record <file>
./fk compare-baseline <file>
```

The comparison fails when a test fails that passes upstream, and when one of upstream's tests no longer runs. `fork/reports/baseline-<tag>.<system>.json` is upstream's record on that system: `./fk tests --root <clone at the tag> --record <file>`, then `./fk save-baseline <file>`. A difference we want is listed with its reason in `fork/rules/expected-differences.json`.

## What an update costs

[This report](../../fork/reports/hook-replay.json) shows how the first rules, without patches, fit upstream's releases before the one we started from.
