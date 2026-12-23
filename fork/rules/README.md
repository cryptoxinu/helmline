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
| `replace`  | `{ file, preimage, with? }`, content in `files/`                  | Upstream removed the file or made it a symlink, or another rule moves or edits it. A changed file is reported      |
| `limits`   | `{ id, files, find, max }`                                        | A changed file holds a longer string                                                                               |

`edits` see upstream's text before any renaming, so a rule shows what upstream wrote.

`owned-paths.txt` and `derived.txt` say who owns a path. Upstream owns everything they do not list.

| File                                | Holds                                                                             |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| `index.mjs`                         | The order; nothing else                                                           |
| `names.mjs`                         | Every name a rule writes, derived from `fork/identity.json`                       |
| `identity.mjs`                      | Names, identifiers, schemes, the command                                          |
| `egress.mjs`                        | Every address, key and default that sent something to upstream                    |
| `structure.mjs`                     | What is left out or moved, and the links into it                                  |
| `artwork.mjs`, `mark.mjs`, `files/` | Pictures. `node fork/tool/artwork/draw.mjs <installed checkout>` draws them again |

Internal names stay as upstream wrote them (`@t3tools/*`, `T3*` modules, storage keys that start with `t3code`, the workspace package `t3`): nobody sees them, and renaming them would touch most of the tree. What the system, another program or a person can see is renamed, so that both apps run side by side on one Mac.
