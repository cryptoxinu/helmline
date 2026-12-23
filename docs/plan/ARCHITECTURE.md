# Architecture rules

These rules keep the app easy to update. Each one is enforced by a check, not by memory. PLAN.md says what is built; this page says how all of our code is shaped.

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

Each feature has one manifest, which is data only: its id, routes with the role each needs, settings with defaults, stored data with its version, and what it needs from a provider. It has one entry per app it appears in. Adding it is one folder, one id in the registry, and one line in the composition root of each app that shows it. Every feature has an off switch.

**Check:** for each feature, the app builds and its core tests pass with that registry line removed. If removing one feature breaks another, the boundary is wrong.

## 3. Providers are data

Code asks "can this provider take a message while it works?", never "is this Claude?". Each provider has one adapter and one capability list, with the CLI version it was last checked against. A missing capability hides or changes the control, as DESIGN.md says.

A new provider means one adapter, one capability list and one pass of the shared provider test set. **Check:** provider names appear only in adapters, capability lists, tests and display labels.

## 4. File size

|                       | Aim       | Hard limit |
| --------------------- | --------- | ---------- |
| Source file           | 250 lines | 400        |
| Function              | 40 lines  | 80         |
| Screen component file | 200 lines | 300        |

This covers code we own. Generated files, fixtures and upstream files are exempt; some upstream files exceed 20,000 lines, which is why we hook into them and never build inside them. There is no exception list: a file over the limit is split by job, not into `part2`. **Check:** `./fk gate` fails.

## 5. The phone and the Mac

Upstream already gives every stream a sequence, cached snapshots, and a durable outbox. We use those and do not write a second sync engine. We add:

1. **Every command has an id and a receipt.** Received, applied, expired or unknown; without an answer the app says unknown and never guesses. Sending it twice does nothing the second time. A tap is never redirected to a newer run.
2. **Gaps are found, not hoped for.** Sequence numbers are global, so one phone's need not be adjacent. The Mac gives its log an identity that changes when the database is replaced, and a digest per view; the phone compares them on connect, on return to the foreground and while live, and refetches what differs.
3. **One set of selectors.** Phone, Mac, widget and Lock Screen use the same functions for buckets and counts.
4. **Old phones keep working.** Upstream refuses to connect unless both sides have exactly the same protocol number, and has no check for smaller changes. So every Mac update is tested against the last two phone builds. An update that changes the number waits until the phone runs a build that speaks both; the Mac holds it and says "Update your phone first".
5. **Our own endpoints only grow.** Fields are added, never renamed or repurposed. Unknown fields are ignored and unknown events show as a plain row.

**Check:** one replay test drops, delays, repeats and reorders messages, sleeps the Mac, switches networks and restarts each side at random points, then requires one effect per accepted action at its exact target, identical state and no command applied twice. It runs with fixed seeds in CI and with new random seeds nightly.

## 6. Your skills, plugins and MCP servers work on day one

The app starts the CLIs already installed, with the setup they already have. It keeps no copies and needs no import.

- Whatever a CLI loads in the terminal for a project, it also loads here. **Check:** for each provider, compare the skills, plugins, MCP servers and hooks reported in the terminal with those reported in the app. The lists must match, and the expected test entries must be in both, because two empty lists also match.
- Accounts with separate home folders can have different tools. The Accounts screen shows the difference, and an automatic move prefers an account that has the tools the thread has used.
- The Tools screen reads what is really loaded. Turning something on or off uses that CLI's own setting.

## 7. Keeping up

Two inputs, never mixed:

| Input                     | What happens                                                             | What we touch                             |
| ------------------------- | ------------------------------------------------------------------------ | ----------------------------------------- |
| A new T3 release          | The fork tool rebuilds our base, reapplies our hooks and runs every gate | Adapters and hooks only                   |
| A new idea or CLI feature | The radar proposes it, the owner picks, it becomes one work package      | One feature folder or one capability line |

**Budgets, reported on every sync:** at most 20 upstream files patched and 150 lines in total; at most 5 adapter files changed for an ordinary T3 release; no feature module changed. Two syncs in a row over budget means the seam is wrong and gets fixed before new features.

**Proof before we rely on it:** the real rules are replayed across the last three stable T3 releases in M0, and the real hooks as soon as they exist. Until then the cost of an update is an estimate.

## 8. Everyday rules

- One reason to change per file. Name files after what they do. No `utils`, `helpers` or `misc`.
- Settings and stored data carry a version and a tested migration. Upstream's database is never altered.
- Errors say what failed and what to do. Nothing is swallowed.
- Tests sit beside the code. A bug fix starts with a test that fails.
- Every feature folder has a README of at most 40 lines: what it does, its port, how it fails.
