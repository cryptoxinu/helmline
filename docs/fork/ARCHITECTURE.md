# Architecture rules

These rules keep the app easy to update. `./fk gate` and the tests enforce most of them.

**The goal in one sentence:** when T3, Claude Code, Codex or Antigravity changes, we fix one small file, and when we like a new idea, we add one folder.

## 1. Four layers, one direction

```
screens  ->  client state  ->  contract  <-  server module  ->  ports  <-  adapters  ->  upstream T3, CLIs, GitHub, Apple
```

| Layer            | Holds                                                                                | May import                             |
| ---------------- | ------------------------------------------------------------------------------------ | -------------------------------------- |
| Contract         | Schemas, ids, pure rules (state buckets, account choice). No I/O                     | Nothing of ours except other contracts |
| Server module    | One feature's logic and storage                                                      | Its contract, ports                    |
| Port             | The small interface a feature needs from outside, written in our words               | Contracts                              |
| Adapter          | The only code that touches upstream T3, a CLI, GitHub or Apple                       | Its port, and the outside thing        |
| Client state     | Caches and selectors shared by phone and Mac                                         | Contracts                              |
| Screens          | Layout and gestures. No rules, no counting                                           | Contract, client state, kit, adapters  |
| Composition root | One file per app (server, web, phone). Binds modules, adapters and screens. No logic | The entries for its own app            |

Only adapter folders and the component kit may import upstream code (`@t3tools/*` or upstream app paths). The kit gives upstream's controls our names, so a changed control is fixed in one file. **Check:** an import-boundary test over every owned file, and no import cycles.

## 2. A feature is a folder

Each feature is one folder per app it appears in, one line in that app's composition root (`apps/*/src/fork/compose`), and one-line hooks where upstream has to call it. Taking the line out takes the feature out, and no feature may need another one.

## 3. Providers are data

Code asks "can this provider take a message while it works?", never "is this Claude?". Each provider has one adapter and one capability list, with the CLI version it was last checked against. A missing capability hides or changes the control.

**Check:** provider names appear only in adapters, capability lists, tests and display labels.

## 4. File size

|                       | Aim       | Hard limit |
| --------------------- | --------- | ---------- |
| Source file           | 250 lines | 400        |
| Function              | 40 lines  | 80         |
| Screen component file | 200 lines | 300        |

This covers code we own. Generated files, fixtures and upstream files are exempt; some upstream files exceed 20,000 lines, which is why we hook into them and never build inside them. There is no exception list: a file over the limit is split by job, not into `part2`. **Check:** `./fk gate` fails.

## 5. The phone and the Mac

Upstream already gives every stream a sequence, cached snapshots and a durable outbox. We use those and do not write a second sync engine. What we add keeps to this:

1. **Every command has an id.** Sending it twice does nothing the second time.
2. **One set of rules for both.** The phone, the Mac, the widget and the Lock Screen card use the same functions (`packages/fork-core`) to sort and count threads.
3. **Our own messages only grow.** Fields are added, never renamed or used for something else. An older phone ignores what it does not know.

## 6. Your skills, plugins and MCP servers

The app starts the agents' own programs with the setup they already have. It keeps no copies and needs no import.

## 7. Keeping up

Whether T3's way or ours is better is asked for each feature, by [UPDATES.md](UPDATES.md). Two inputs, never mixed:

| Input                       | What happens                                                             | What we touch           |
| --------------------------- | ------------------------------------------------------------------------ | ----------------------- |
| A new T3 release            | The fork tool rebuilds our base, reapplies our hooks and runs every gate | Adapters and hooks only |
| A new idea or agent feature | It becomes one feature folder or one capability line                     | That folder only        |

**Budget** (`fork/gates/budget.json`), in two parts:

- **Patches by hand:** at most 20 upstream files and 150 lines. `./fk verify` fails above it.
- **Edits by rules** (`fork/rules/*.mjs`): each one is a place where a new release can stop the update. `./fk gate` counts them and the upstream files they reach into, prints both for every rule file, and fails when the ones for features pass their ceiling. A rule file counts as a feature unless `budget.json` lists it under names, privacy or removals; those are printed and have no ceiling. Edits to upstream's tests count too. Not counted: upstream's own later fixes in `fork/taken/`, which leave with the release that brings them, replacements of a word over the whole tree, moved, left out and replaced files. The ceiling only goes down; a feature that needs more hooks first takes some out.

## 8. Everyday rules

- One reason to change per file. Name files after what they do. No `utils`, `helpers` or `misc`.
- Settings and stored data carry a version and a tested migration. Upstream's database is never altered.
- Errors say what failed and what to do. Nothing is swallowed.
- Tests sit beside the code. A bug fix starts with a test that fails.
- Every feature folder has a README of at most 40 lines: what it does, its port, how it fails.
