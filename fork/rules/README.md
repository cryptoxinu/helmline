# Rules

`index.mjs` exports a function from `fork/identity.json` to a rule set. `./fk transform` applies it in this order. A rule that no longer fits stops the run.

| Key        | Shape                                                             | Stops when                                                                                                         |
| ---------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `edits`    | `{ id, kind: "anchored", file, find, to, sites? }`                | `find` does not match exactly `sites` times (1 by default)                                                         |
| `edits`    | `{ id, kind: "critical", file, before, after, sites }`            | The exact text `before` is not there `sites` times. For telemetry, exporters, update feeds, tokens and URL schemes |
| `edits`    | `{ id, kind: "anyOf", options: [edit, ...] }`                     | None or several of the options fit                                                                                 |
| `jsonSet`  | `{ id, file, path: [...], value \| remove, expect? }`             | The parent is missing, or upstream's value is not `expect`                                                         |
| `relocate` | `{ id, from, to }`, `to` may be a function                        | Nothing matches, or the target exists                                                                              |
| `prune`    | patterns                                                          | A pattern matches nothing                                                                                          |
| `literals` | `{ id, find: /…/g, to, min }`, over `scope: { include, exclude }` | Fewer than `min` hits, catalogs included. With `files` it covers those files alone and no catalog                  |
| `catalogs` | folders with `en.json`                                            | No English catalog. A message whose key cannot be computed falls back to English and is reported                   |
| `joins`    | English fragments                                                 | The number of messages found differs. For a message whose source line wraps differently after a rename             |
| `drops`    | English fragments                                                 | The number of messages found differs. For a message whose sentence an edit takes out of the source                 |
| `replace`  | `{ file, preimage, with? }`, content in `files/`                  | Upstream removed the file or made it a symlink, or another rule moves or edits it. A changed file is reported      |
| `limits`   | `{ id, files, find, max }`                                        | A changed file holds a longer string                                                                               |

`edits` see upstream's text before any renaming, so a rule shows what upstream wrote.

`owned-paths.txt` and `derived.txt` say who owns a path. Upstream owns everything they do not list.

| File                                | Holds                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| `index.mjs`                         | The order; nothing else                                                              |
| `names.mjs`                         | Every name a rule writes, derived from `fork/identity.json`                          |
| `identity.mjs`                      | Names, identifiers, schemes, the command                                             |
| `identity-edits.mjs`                | The places where our name needs an edit instead of a replacement                     |
| `egress.mjs`                        | Every address, key and default that sent something to upstream                       |
| `structure.mjs`                     | What is left out or moved, and the links into it                                     |
| `guide.mjs`                         | Pages of upstream's guide that do not apply here                                     |
| `hosted.mjs`                        | What only upstream's website or team could answer                                    |
| `accent.mjs`                        | Ink and paper instead of upstream's blue                                             |
| `defaults.mjs`                      | Upstream's switches that are on here                                                 |
| `crew.mjs`                          | What agents are told beyond upstream's words: the crew, and to wait without sleeping |
| `backports.mjs`                     | Fixes upstream made after the release we build on                                    |
| `backportTests.mjs`                 | Upstream's tests for those fixes                                                     |
| `connection.mjs`                    | Turns that the network cut off go on by themselves                                   |
| `phone.mjs`                         | The phone's tab bar and settings rows                                                |
| `artwork.mjs`, `mark.mjs`, `files/` | Pictures. `node fork/tool/artwork/draw.mjs <installed checkout>` draws them again    |

What the system, another program, an agent or a person can see is renamed, so that both apps run side by side on one Mac: every `t3code`, the command, folders, ports, variables, branch metadata and the name of our tools in an agent's list. What stays is seen by nobody: `@t3tools/*`, `T3*` modules, the workspace package `t3`, the lint plugin. `T3_PROJECT_ROOT`, `T3_WORKTREE_*` and the file name `t3.json` stay too, because people's own projects use them.
