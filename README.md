# Helmline

An unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code): a desktop app and iPhone app that drive the coding agents already installed on your Mac (Claude Code, Codex and others). It sends no analytics, uses no account of upstream's and has no cloud of its own.

**Not affiliated with, endorsed by or maintained by T3 Tools Inc.** For the original, supported app, use T3 Code. Please report problems with this fork here, never to upstream.

"Helmline" is a working name. The fork is built for personal use and is not finished: see [the build status](docs/plan/STATUS.md).

## How it is made

Upstream's code is not edited by hand. A tool takes a T3 Code release, applies the rules in [`fork/rules`](fork/rules/README.md) (names, pictures, network addresses, what is left out) and commits the result. Our own features live in their own folders. That is what keeps upstream updates cheap.

| Read                                                   | For                                         |
| ------------------------------------------------------ | ------------------------------------------- |
| [docs/plan/PLAN.md](docs/plan/PLAN.md)                 | What this fork changes and what it promises |
| [docs/plan/ARCHITECTURE.md](docs/plan/ARCHITECTURE.md) | The rules our code follows                  |
| [docs/plan/STATUS.md](docs/plan/STATUS.md)             | What works today                            |
| [docs/user](docs/user)                                 | Upstream's user guide, with our name in it  |

## Licence

MIT, as upstream. [`LICENSE`](LICENSE) is upstream's, unchanged; [`NOTICE`](NOTICE) covers the rest.
