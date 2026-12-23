# Helmline master plan

Helmline is a working name. It is an unofficial, rebranded, privacy-respecting fork of T3 Code (MIT) plus an iOS app on the owner's own TestFlight. It is not affiliated with, endorsed by or maintained by upstream.
Status: plan, version 3, 2026-12-23: revised after an independent audit and a build proof, then for design version 4 and the flagship features. Nothing in this file has been built unless a line says "measured" or "read in source".
Companion files: [STATUS.md](STATUS.md) (start here to build: how to run the plan, every package's state, each phase's exit gate), [WORK-PACKAGES.md](WORK-PACKAGES.md) (what each package is, and which check closes each audit finding), [DECISIONS.md](DECISIONS.md) (why), [ARCHITECTURE.md](ARCHITECTURE.md) (binding rules for all code we own), [DESIGN.md](DESIGN.md) and [mockups/index.html](mockups/index.html) (the iPhone app).

Words used below: **upstream** = T3 Code. **v1** = phase 1 (M0 to M5). **ASSUMPTION** = believed, not tested. **SPIKE** = a short experiment that must run before the work depending on it. `<repo>` = this repository.

## 1. Summary (two-minute read)

**What you get.** On the Mac: the same app as upstream, under its own name, with every upstream-operated service removed: no analytics, no exporters, no hosted sign-in, no relay, no upstream update feeds. On the iPhone: an app of its own design that pairs with your Mac over Tailscale HTTPS and shows in ten seconds what needs you, what every agent is doing and what is done. Push goes straight from your Mac. **Then six things upstream does not do** (section 9.4): a queue that puts first the answer that frees the most stopped work, accounts that hand work to each other before a limit, pull requests sorted by what they need with bounded fixes, crews audited by another vendor's model, context you can see and pin, and one list of the tools every agent really has. Each must beat upstream, at `v0.1.17` and at its current `main`, on a measured number, or it is cut.

**How it stays current.** We do not merge upstream. A script regenerates our tree from each clean upstream stable tag, applies our rules and a few small patches, and stops when anything looks new or wrong. The result is a candidate. **No workflow merges or releases in v1:** a candidate is accepted only after its gates pass and an independent audit of that exact candidate says GO, and every release is yours to approve. Measured by replaying 13 stable release steps over 8 weeks: merging a full rebrand gave 568 conflicted files (589 with the step to `main`); the scripted transform has no merge and so gave 0 merge conflicts, and its rules needed about one repair a week. That zero is about Git conflicts only, not about rule or gate failures.

**How features survive regeneration.** New code lives in our own folders. A hook into an upstream file is edited in place and captured with one command (`./fk capture`) as a small patch. CI rebuilds the tree from its parts on every pull request and fails if the result differs from what was committed.

**Order of work.** 71 packages; section 3 gives what ships and the demo for each. **Phase 1 (44 packages) is the smallest thing worth having on your phone:** M0 the fork machine, M1 a private Mac build beside upstream and then the public repository, M2 the phone pairs and answers on our own screens, M3 fluid sync, M4 the phone core (talk to a running agent, agents, start anything, projects, accounts, changes), M5 Apple membership, TestFlight and push. **Phase 2 (27 packages) is the flagships, in this order:** M6 account autopilot, M7 ship loop, M8 crews, M9 visible context, M10 toolbox; M11 (radar and the trust layer) can run beside any of them.

**What it costs you.** One Apple Developer membership at M5, the end of phase 1. A Tailscale account. A few minutes a week: the radar digest, and a look when a sync candidate needs you. The Mac runs the server and must be awake for the phone to reach it. No other server to run.

**Biggest risks.** Upstream changes faster than our rules (about 9,800 commits a month, about 1,000 of them in the phone app). Upstream retires the Expo phone app. Free CI runners are small for iOS builds, and a free hosted iOS build is unproven until one run is green. The Claude usage call we rely on is marked experimental. Section 13 gives the trigger and the response for each.

**How it gets built.** Opus 5.6 executes one package at a time from [STATUS.md](STATUS.md); Astra 6.3 audits risky packages and writes GO or NO-GO at the end of each phase. **Everything that needs you** is one list in section 15, each item with its phase and a default, so work does not stop.

## 2. Product principles

1. **Mac: one to one first. Phone: its own design.** On the Mac, upstream behaviour is kept unless it conflicts with privacy. On the phone, our own shell and screens sit around upstream's working engines (DESIGN.md).
2. **Private by construction.** A privacy promise counts only when a test can fail it. Off switches are enforced where data leaves, not in settings screens.
3. **The Mac is the authority.** The phone shows a cache with its age, then catches up. No second source of truth, no new sync protocol.
4. **Small and right.** One owner, one Mac, one phone, several Claude and Codex accounts, many agents. We do not build for teams. Where a fix can be "do less", we do less.
5. **Stay regenerable.** Anything that cannot survive regeneration from a clean upstream tag is not finished.
6. **Clean routes over cut features.** When a wanted feature has a risky implementation, we find another route. Example: "Use reset" hands over to the official CLI instead of reading tokens.
7. **Honest states.** Every screen says how old its data is and why an action is unavailable. An outcome we do not know is shown as unknown.
8. **Public and clean.** No personal data in the repo, its history or its CI logs. MIT and Apache code may be reused with notices. Closed, GPL and AGPL products inform behaviour only.

## 3. Milestones and the demo that proves each

Preparation for a later milestone may run early. A milestone **closes** only when all its packages are done, its demo has run once on that commit on synthetic projects, and the phase audit says GO (STATUS.md, section 2).

| | Ships | Demo |
|---|---|---|
| **M0** | `fork/` tool: transform, pure base commits, capture, three verify modes, candidates, compare-and-swap promotion. First tree from stable tag `v0.1.17`. Frozen install, typecheck, lint and unit tests green or equal to upstream's own failures. | `./fk verify` and `./fk gate` exit 0. The same inputs give the same base commit on a second clone. Hand-edit an upstream file without capturing it: CI fails and prints the fix. |
| **M1** | Privacy rules with sink tests. Unsigned desktop build with its own name, data folder, port and URL scheme. Your existing skills, plugins, MCP servers and hooks load as they do in the terminal. Limits in the sidebar with account choice. Sync intake that only opens candidates, with the upgrade gate and the old-phone check. The publish check. | The app runs beside upstream; a canary copy of upstream's data and settings is untouched. One Claude and one Codex thread finish. What each CLI reports loaded in the terminal equals what it reports in the app. Capture: 15 minutes idle plus scripted use shows no destination outside the allowlist, DNS included, for the built server and for the packaged Mac app. One refused and one accepted fixture sync. |
| **M2** | Expo app under our identity, cloud off. Pairing over Tailscale Serve HTTPS with a key-bound session. Roles tested against a hand-written matrix. Face ID gate at final transmission. Our phone shell, Home and the approval sheet. Unsigned archive script. | The simulator opens the decoded pairing link. A Monitor is refused when it tries to send. An Operator approves one request on our sheet after Face ID; the server gets exactly one answer. Revoke on the Mac cuts the open app off within 5 s. |
| **M3** | Path monitor, replacement race on network change, frozen-target resend with receipts, gap detection and the foreground digest check, running-thread cache, local latency log. | The fault replay test drops, delays, repeats and reorders messages, sleeps the Mac and restarts both sides on 1,000 seeds: both sides end in the same state and no command runs twice. The harness flips the network 30 times: recovery stays inside the budget in section 8.4, and nothing lands on another request or run. |
| **M4** | The phone core: message box with Send Now, Queue and Stop; Agents and one subagent; Start Something; Projects; the Accounts table and widget; Changes. Whole-app visual review. | 100 threads on two Macs and four accounts, one with 30 subagents. Find any thread in two taps. Stop one dev server from its project. Send one message now, queue two, reorder them. Stop one subagent. Start a thread from a finished one. One fixture shows the same states and counts on Home, Projects, Accounts, Agents and the Lock Screen view. Limits match on Mac, phone and widget. |
| **M5** | Release rehearsal without credentials, then signing, TestFlight, direct APNs push, Live Activity, device measurements. **Phase 1 ends here.** | An alert whose payload has no content reaches the locked phone; the name on it was fetched by the phone from the Mac, or it reads "A thread needs you". Tap, Face ID, and the request is current. Measured numbers replace targets in section 8.4 where they were measured. |
| **M6** | Account autopilot: the head-to-head harness, the policy, one scheduler for every start, moves between turns from a record kept after every turn, the rules screen and the list of moves. | Twenty jobs start at once with room for two: two start, the rest wait for the earliest refill. An account runs out at the third turn: the thread carries on with the account the rules pick, the move is listed, Undo puts it back from the next turn. More jobs finish by the same time than on upstream, with no start made without room. |
| **M7** | Ship loop: checks as a typed feed, the GitHub tab, triage, bounded automatic fixes on branches the app owns, preflight, one readiness line tied to the exact commit. | A real failure, a flaky one and a runner failure: only the real one reaches an agent, at most twice, as a cleaned excerpt; the others get one re-run; a new commit makes old green results stale; you merge. Fewer owner actions than on upstream. |
| **M8** | Crews: preset steps with a model each, an audit by a model from another vendor on a frozen diff without the builder's chat, bounded rounds; the Mac status page and review. | A plan, build, audit crew runs; "changes requested" appears under Needs you with findings; a fallback never makes the auditor the builder's vendor; changing the diff clears the verdict. Fewer owner actions than on upstream to get both seeded findings to the builder. |
| **M9** | Visible context: pins, separate receipts for compaction, handoff and file checkpoint, a way back. | Five pinned facts are in the next request actually sent after a compaction and a handoff, word for word; a new thread starts from the checkpoint. |
| **M10** | Toolbox: one list of the skills, plugins, MCP servers and hooks each agent and account really has loaded, with the CLI's own switch and a notice when one changes. No installer. | Six tools change on disk, three of them gaining access: every change is shown under Needs you before the tool next runs. |
| **M11** | Capability list, unknown-event fallback, radar digest; checkpoints that cover shell edits; sandbox with secrets blocked. | A replayed stream with an unknown event shows a generic row. Two collections give a digest of at most five proposals. Ten shell-edit cases restore. Planted secret files cannot be read. |

## 4. Architecture

```
 iPhone (Expo app)                               Mac (the owner's; must be awake)
 +----------------------+   HTTPS + WSS inside   +--------------------------------------------+
 | client-runtime (T3)  |<--- Tailscale -------->| tailscale serve -> 127.0.0.1:<port>        |
 | our shell + screens  |    (WireGuard)         | Helmline server (Node, from upstream)      |
 | upstream engines:    |                        |  |- orchestration, auth, SQLite  (upstream)|
 |  feed, diff, terminal|                        |  |- fork-server layer: limits, checks,     |
 | Face ID gate         |<-- APNs, content-free -|  |    push, risk cues            (ours)    |
 | widget, Live Activity|                        |  '- provider adapters -> claude, codex ... |
 +----------------------+   Apple APNs <-- the --|       (your installed CLIs, your logins)   |
                                     owner's key | Web UI and Electron shell, served locally  |
                                                 +--------------------------------------------+
 At run time the Mac talks to: Tailscale, APNs, the CLIs' own vendors, your git remotes. Nothing else by default.
```

- **Server, web, desktop, phone runtime and engines:** upstream code, regenerated per release. We change defaults and identity through rules.
- **Our code:** `packages/fork-*` (shared logic), `apps/*/src/fork/` (screens), one composition layer per app. Each app has a few one-line seams that call into our code.
- **Data:** upstream's SQLite stays untouched. A separate SQLite file holds only what must persist across clients (account labels, device registrations), so upstream's numbered migrations never collide with ours.
- **Binding rules:** [ARCHITECTURE.md](ARCHITECTURE.md) governs every file we own (layers and import direction, one folder and one manifest per feature, providers as data, file sizes, the phone and Mac rules, day-one tools, update budgets). It is not repeated here; `./fk gate` enforces it (WP-01a, WP-09, WP-17).
- **Wire:** our endpoints sit under our own HTTP prefix, each declared with the role it needs. We avoid editing upstream's RPC contract files, which change daily.

## 5. Repo layout

| Path | Owner | Contents |
|---|---|---|
| `fork/identity.json` | ours | Name, ids, URL scheme, data folder, default port. The only place the brand is written. |
| `fork/UPSTREAM` | generated | Upstream tag, upstream commit, input digest, base commit id. |
| `fork/rules/` | ours | Identity and egress rules, replacement files (icons, wordmarks), prune list, owned-path list, derived-file list, wording, expected differences. |
| `fork/patches/` | generated by `./fk capture` | One `.patch` per upstream file we hook into, at the same relative path. |
| `fork/tool/`, `./fk` | ours | The fork tool. Node, no dependencies, no network. |
| `fork/gates/` | ours | Vendor-identifier patterns, egress allowlist, PII patterns, patch budget, upstream-artwork hashes, the role matrix, the privileged-sends table. |
| `fork/reviews/`, `fork/reports/` | ours | Review records for sync candidates; baselines and sync reports. |
| `fork/radar/` | ours | Sources and digests. |
| `packages/fork-*` | ours | `fork-core`, `fork-server`, `fork-inbox`, `fork-limits`, `fork-push`, `fork-sync`, `fork-capabilities`. |
| `apps/web/src/fork/`, `apps/mobile/src/fork/`, `apps/mobile/modules/fork-*` | ours | Screens, the phone shell, engine adapters, native modules. |
| `.github/` | ours | Only `fork-*.yml` workflows. Upstream's `.github` is pruned. |
| `README.md`, `AGENTS.md`, `CLAUDE.md`, `NOTICE`, `t3.json`, `docs/plan/`, `docs/fork/` | ours | Upstream's agent instruction files are moved to `docs/upstream/` and treated as data. |
| `LICENSE` | upstream, never edited | `third-party-licenses/` is regenerated by upstream's generator and its change is reviewed. |
| everything else | generated | Do not edit by hand, except through capture. |

Every path has exactly one owner class: owned, derived or upstream. Our names are brand-neutral (`fork-*`) on purpose. Upstream's internal names (`@t3tools/*`, `T3CODE_*` variables, `T3*` module names) stay, because renaming them would multiply sync work; the few places where one is shown to a user are covered by wording rules.

Pruned from the tree: `.repos/` (about 29,500 vendored reference files, never loaded), `apps/marketing`, `apps/docs`, `infra/`, upstream's `.github`, `TRADEMARK.md`, `CONTRIBUTING.md`. ASSUMPTION: the stable tag still builds after pruning; WP-03 proves it or swaps a directory for an empty stub package. Measured on `main`: it does.

## 6. Upstream sync

### 6.1 The model

```
upstream stable tag at a pinned commit (read with `git archive`; no upstream object enters this repo)
   -> prune + rules + replacement files   = BASE   (a parentless commit, a pure function of its inputs,
                                                    kept as an immutable tag base/<digest>; already private,
                                                    rebranded and free of upstream artwork)
   -> + patches + owned paths + derived files  = CANDIDATE  (a branch)  -> accepted ->  MAIN
```

`main` is always reproducible from `(upstream commit, fork/)`. CI checks that on every pull request, offline, from the base tag. For a candidate, a separate job re-derives the base from upstream and compares commit ids **before** it can be accepted.

We chose a **committed generated tree** over an overlay-only repo (DECISIONS D2): an agent can clone and work at once, what you read is what ships, and our build never depends on upstream staying available.

### 6.2 Day to day: what a developer types

```
git switch -c wp-24-home                 # one work package, one branch, one worktree
./fk run vp i --frozen-lockfile         # install; every run gets a temporary home and a scrubbed environment
./fk run vp run dev                     # server + web with isolated state
# 1. Write code in owned paths. Just commit it.
# 2. Need a hook in an upstream file? Edit it in place: one import, one call. Then:
./fk capture                            # writes fork/patches/<same path>.patch for every upstream file you touched
git add <files by name>
./fk verify --staged                    # tree == base + patches + owned; round trip; budget; vendor and PII gates
./fk run vp run check:changed && ./fk run vp test run <test files>
git commit
```

| You want to | You do | It survives a sync because |
|---|---|---|
| Add a feature | Create files in owned paths | Owned paths are copied byte for byte |
| Hook into an upstream file | Edit in place, `./fk capture` | The patch is refreshed three-way on the new base; a conflict, or a deleted or renamed target, stops the sync; a caller-level test proves the hook still renders |
| Change a name, id, host or default | Edit `fork/rules/`, run `./fk rebase` | The rule re-runs on every upstream tag and must match, or the sync stops |
| Replace an upstream file or asset | Put it in `fork/rules/files/`, add a `replace` rule | Applied when the base is built; fails if upstream removed the target; reported if upstream changed it |
| Remove an upstream path | Add it to the prune list | Reported if the path disappears or grows |
| Add a dependency | Add it to a `fork-*` package, `./fk regen --derived` | The lockfile is regenerated; the sync report lists the delta |

Rules that keep this cheap:

- **Patches are seams, not features.** Budget (ARCHITECTURE section 7): at most 20 patched upstream files and 150 changed lines in total; an ordinary upstream release changes at most five of our adapter files and no feature module; two syncs over budget and the seam is fixed before new features. Each hook is one import and one call.
- **One patch file per upstream file,** always produced by `./fk capture`. Two branches that touch the same upstream file: the second rebuilds on the merged tip and re-captures, and both hooks' tests must pass.
- **Privacy, identity and artwork are rules, never patches.** Rules fail closed. The base is therefore already private and already free of upstream's art before any feature patch exists, so it is safe in a public repo.
- **Derived files are regenerated, never patched:** `pnpm-lock.yaml`, the route tree, translation catalogs.
- **Registries, not more seams.** After WP-09 and WP-17, a new screen or route is one line in an owned registry file.

Built so far: the transform and the gate exist as prototypes. Measured on `main` (2026-12-23): transform 16 s, 1,115 files changed, 0 rule failures; frozen install, format, lint and types pass after three small fixes; the server is ready in about 12 s. Measured on tags: the transform parsed 13 stable tags and 56 nightlies; the snapshot script ran on two nightlies. **Not built:** pure base commits, capture, verify, three-way refresh, intake, promotion (WP-01b, WP-08). 

**What a hook costs per release, measured.** One inserted line was replayed at up to 60 random positions in eleven likely seam files across nine consecutive stable releases (`v0.1.8` to `v0.1.17`) with a three-way merge. A one-line hook conflicted in 1% to 9% of releases depending on the file: `apps/server/src/ws.ts` was worst (8.9%), then `ProviderTurnStartService.ts` (7.2%); the phone's `app.config.ts` (1.1%) and `Stack.tsx` (2.2%) were best. No seam file was removed or renamed. With twenty hooks, expect about one conflict per release, each a one-line fix. Consequences: we do not use `ws.ts` as a seam where another exists, and autopilot's admission is one call where a run is created, with only a reservation check in `ProviderTurnStartService.ts` (WP-62). The measurement is of text only; every hook keeps a test at its caller. **Final proof:** WP-02 and WP-03 replay the real rules and hooks across the last three stable tags and record the cost, and every sync reruns it.

### 6.3 Cadence

- Daily: dry-run the newest nightly. Report only. It warns about rule breaks about a week early.
- Each stable tag (plain `vMAJOR.MINOR.PATCH` only): a draft candidate is opened when the tag is first seen and becomes ready 48 hours later if the tag still points at the same commit. If several are waiting, the newest wins. Security fixes skip the wait, never the gates.
- Pin the commit, not the tag name. Upstream tags are lightweight and unsigned. The first pin is set by hand and reviewed.
- If a repair is not ready, stay on the last accepted release.
- Upstream shipped ten stable tags in six weeks (2026-11-09 to 2026-12-18), so expect an intake most weeks and plan repairs as routine work.
- **Old phones keep working.** Every candidate is tested against the last two phone builds. Upstream connects a phone only when its protocol number equals the Mac's exactly (read in source; it changed once, on 2026-10-02): a candidate that changes it waits for a phone build that speaks both numbers, and until then the Mac says "Update your phone first" (WP-08).

### 6.4 Gates, cheapest first

The tool, rules and gates that judge a candidate are the ones on the last accepted `main`, never the candidate's own.

| # | Gate | Blocks when |
|---|---|---|
| G1 | Pin and ancestry | The tag moved, is not a stable version, or does not descend from the pin recorded on the protected `main` |
| G2 | Rules and patches | A rule missed its conditions; a patch needs a hand merge; a patched, replaced or registered-into file was deleted, renamed or dropped by its caller |
| G3 | Vendor-identifier gate | Any upstream name, domain, bundle id, key shape, team id, URL scheme, data folder or artwork survives in the **final** tree or the packaged output, outside the exact places listed as allowed (attribution, internal identifiers, the rules themselves) |
| G4 | Intake report | The raw upstream change, read before pruning, holds something that needs review (scripts, workflows, dependencies, native code, entitlements, binaries, instruction files, new hosts, new or changed network calls) and no review record exists for this exact candidate |
| G5 | Frozen install | Lockfile drift, or a lifecycle script outside the allowlist. Runs with no secrets |
| G6 | Build checks | Regenerated routes and catalogs, typecheck, lint, unit tests (sharded), a caller-level test per seam |
| G7 | Egress capture | Any connection or DNS lookup outside the allowlist from a fresh profile, idle and in scripted use |
| G8 | Upgrade and rollback | A synthetic database from the previous release fails to migrate, read, write or restart; or its backup cannot be reopened by the previous build |
| G9 | PII and publish check | Any pattern hit in a tree, message, author, committer, tag or reachable object about to be pushed |

A green gate is evidence about the paths exercised, not proof of absence. G4 exists because three of the nine rule breaks measured came from new surface that no conflict would have shown, and because a new file can call an existing network client with no new literal at all.

**When a gate fails,** the tool writes a failure file and a repair brief. The executor starts a repair session. It may edit only `fork/rules/` and patches, in its own reviewed pull request; it may not touch the gate that failed, the allowlists or the tests. If the repair is in one of our adapters, that is its own reviewed change and counts towards the update budget. Upstream code, comments, commit messages and instruction files are data to it. Changes to egress rules, telemetry, updates, signing or the gates need an Astra audit.

**Acceptance and release.** No workflow merges or releases. A candidate is accepted when its gates are green and Astra's audit of that exact candidate id says GO; the executor then promotes it. A candidate whose intake report shows a licence change, a new outside destination, new telemetry or a data migration that cannot be rolled back goes to the owner instead (O4). The owner approves every release. Merging by a workflow may be reconsidered later, as a new decision, after several real syncs.

**Rollback.** Code: revert the sync commit and ship a higher version. Data: before the first migration of a new version the app backs up both stores, upstream's and ours, and does not migrate if that fails; G8 proves through that same path that the backups open with the previous build.

## 7. Privacy and security model

### 7.1 What is removed, and how

| Upstream behaviour (read in source) | Our treatment |
|---|---|
| Product analytics on by default to a first-party host | Three locks: default off, the status resolver hard-locked to off, the vendor domain mapped to a `.invalid` name so a missed URL fails and shows up in the capture |
| Trace, metric and log exporters that take endpoints from the environment, bootstrap or saved settings | Forced to no-op where they are constructed, whatever those inputs say |
| Analytics parameters added to the client's socket URL | Removed in the shared builder |
| Hosted sign-in, relay, tunnels, activity publishing, relay tracing | Built with no public config; never copy `.env.example`; gate rejects the key shapes |
| Model list fetched from upstream's main branch; provider version checks | Bundled list only; checks off by default |
| Price table fetched when Usage opens | Off unless the same setting is on; otherwise tokens with "cost unknown" |
| Link icons fetched from a third-party favicon service | Local glyphs |
| Remote images, video, audio and link previews in messages load automatically | One policy for web and phone: nothing outside is requested until you tap that item |
| Desktop, CLI and server self-update from upstream releases | A feed setting, separate from the repository name and empty by default. Later: our own releases, opt-in |
| Phone: over-the-air JavaScript updates, crash upload, tracing | Off at build time; the archive is inspected for update URLs |
| Claude reset credits: reads the login token on non-Mac hosts and calls the vendor API | The token read and the call are removed; the account-identity helpers the limits code needs stay. The same rule for every provider: our process does not read a login token to call a vendor API |
| Development runs seed state from the default data folder | Off by default; every run uses a temporary home |
| Upstream's hosted web app in pairing and thread links | Direct code and our own URL scheme; "copy link" gives a local link |
| Upstream CI workflows (30, most on paid runners, six with elevated triggers) | Pruned. Only `fork-*.yml` may exist |

### 7.2 Promises and the test for each

| # | Promise | Test |
|---|---|---|
| P1 | A fresh install with no provider and no integration makes no network request outside the allowlist, DNS included | G7 on the built server; a capture of the packaged Mac app before M1 closes; a capture of the phone before M5 closes |
| P2 | No upstream identifier or artwork ships | G3 on the final tree and the packaged output |
| P3 | Telemetry and exporters cannot be switched on by setting, saved state, bootstrap or environment | A local sink that must receive nothing under every combination |
| P4 | No update path points at upstream | G3, a unit test on feed resolution, inspection of the packaged update file |
| P5 | Our process never reads a provider login token to call a vendor API | Injected file access that fails on credential paths; the capture with a signed-in synthetic profile |
| P6 | The fork never opens upstream's data folder or follows its settings | File-access trace with a canary folder and canary endpoints |
| P7 | A Monitor phone can cause only the effects listed for Monitor | Server tests try everything outside a hand-written matrix and expect refusal |
| P8 | Revoking a phone ends its live session within 5 s | Server integration test |
| P9 | The phone holds one key-bound session to one paired HTTPS origin and uses no other route | Pairing and route tests; transport-security check on the built archive |
| P10 | Push carries no user content | Typed envelopes and a property test: only an event class, a count, a phase and an opaque id |
| P11 | The APNs key exists only in the Mac's keychain | Secret scan; vault adapter tests |
| P12 | This app asks for Face ID before every privileged send | A table of every privileged send path, each tested silent with the window closed |
| P13 | No personal data and no raw upstream material in the public repo, its history or CI logs | G9 before every push; the public line starts at a clean snapshot |
| P14 | Outside media in a message is not requested until you tap it | Sink test on web and phone |

P12 protects an unlocked phone in the wrong hands. It is a gate in our app, not a server guarantee: the server's role check is the real boundary, and an Operator session is close to shell access on the Mac. The pairing screen says so.

We do **not** promise: what the agent CLIs send to their own vendors, what a page loaded in a preview does, that a stranger's pull request is free of personal data before it is opened, or that the app works when the Mac is asleep or the network blocks Tailscale. `docs/fork/PRIVACY.md` will list every host the app can contact and why.

### 7.3 Threats we design for

| Threat | Design |
|---|---|
| Hostile network between phone and Mac | HTTPS inside Tailscale only. One stored origin and environment id, checked on every call, renewal, socket, attachment and redirect. No bearer fallback |
| Lost or borrowed phone | One scoped session per device, device-only keychain storage, Face ID at final transmission, privacy cover in the app switcher, server-side revoke |
| Stale, doubled or misdirected approval | The request, run and command id are frozen at the tap. A resend is that same operation for at most 30 s. Unknown outcomes are shown as unknown until the receipt arrives |
| Malicious repository, log or upstream change | Repository text, CI logs, review findings and upstream files are data. Intake reads the raw change before pruning. Candidate jobs hold no secrets and no write token |
| Same-user local malware | Out of scope for app-level controls. We reduce it: keychain for our keys; Electron hardening is a scheduled follow-up |

## 8. Phone, sync and push

### 8.1 Client and transport

- **Client:** `apps/mobile` (Expo), built with no cloud keys. **Our own shell and our own core screens** live in `apps/mobile/src/fork/`; upstream's thread feed, diff viewer, terminal, file viewer, markdown and dictation are kept as engines behind one adapter file each (DECISIONS D28). Logic goes in `packages/fork-*`.
- **Trigger to move to Nitro** (no work is scheduled for it): any one of (a) upstream removes `apps/mobile` or stops landing mobile changes there for two stable tags in a row; (b) a feature we have scheduled exists only in Nitro; (c) `apps/mobile` rules or engine adapters need repair on three syncs in a row. Before moving, Nitro must pass the device checklist in WP-35 with cloud switched off by our rules.
- **Transport:** `tailscale serve` publishes the loopback server at `https://<machine>.<tailnet>.ts.net`. TLS is valid, the server's listener is checked to be loopback-only, and no upstream service is involved.
- **Later option:** an account-free encrypted relay for people without Tailscale. Not in v1.

### 8.2 Pairing and roles

The Mac shows an expiring single-use code in a local window. You pick the role on the Mac before the code appears; the phone shows what was granted and cannot raise it. Pairing ends with a proved key-bound session or with nothing.

| Role | Scopes | Can | Cannot |
|---|---|---|---|
| **Monitor** | `orchestration:read` plus the read scopes its screens need (SPIKE in WP-14) | See threads, diffs, checks, limits, agents | Send, approve, stop, merge, run, change settings |
| **Operator** | Monitor plus `orchestration:operate`, `source-control:write`, `terminal:operate` and our own scoped routes | Approve, answer, send, steer, queue, stop, start, type in a terminal, re-run checks, merge, change switching rules and tool switches | Change access, upstream's settings, providers; use the preview tunnel |

Roles are enforced by the server and tested against `fork/gates/role-effects.json`, a list written by hand and independent of the server's own scope table; anything not listed is denied. Face ID sits at the last step before any privileged send, with a 2-minute window that closes when the app goes to the background. A server-verified step-up is a scheduled follow-up.

### 8.3 Why sync stalls today, and the fix

Read in source: on a network change the client probes the old socket (3 s on nearby routes, 15 s otherwise), with a separate 500 ms silent-socket check that has a 2.5 s floor for remote hosts. The fast "connect a replacement beside the old socket" path, on a 150 ms timer, runs only when the app resumes. The path signal compares only interface type, so Wi-Fi A to Wi-Fi B and VPN changes produce no signal at all.

1. **Path monitor.** A small Swift module reports a fingerprint of the network path: interfaces, gateway, addresses, VPN state.
2. **Race on change.** A path change arms the same replacement race that resume uses. A healthy old socket is kept. ASSUMPTION: this can be done by feeding the existing wakeup stream, with no patch to the supervisor. SPIKE in WP-19; the fallback is a one-line patch.
3. **Frozen-target resend.** Approve, answer and Stop keep the exact request and run they were tapped for. They are resent for at most 30 s, from memory, only while that request is still pending. The row says "Sending", then "Applied", "Not sent" (nothing left the phone, or the Mac refused it) or "Outcome unknown, checking with the Mac"; a tap still on its way at 30 s stays unknown until the Mac says which. The 30 s is a client deadline, not a server promise.
4. **Running-thread cache.** Running threads are saved periodically so a cold start shows recent content with its age.
5. **Quiet gaps.** Under 2 s: content stays, a small "Updating" mark. 2 to 10 s: "Reconnecting"; taps are still accepted. Over 10 s: "Offline, updated 14 s ago"; actions disable with a reason.
6. **Measure.** The app logs native path change, dial start, first frame and caught-up times locally. Nothing is uploaded.
7. **Receipts.** Every command has an id and one of four receipts from the Mac: received, applied, expired, unknown. Accepted is not applied, so the receipt is tied to delivery. Sending an id twice does nothing the second time, and the same id with another target is refused.
8. **Gaps are found.** Not from sequence numbers: they are global, so one phone's need not be adjacent, and at the pin the streams carry no identity of the log. The Mac gives its log an identity that changes when the database is replaced, and a digest per view (thread list, open thread, requests, queue, feeds); the phone compares them on connect, on return to the foreground and once a minute, and refetches what differs (WP-64).
9. **One proof.** A fault replay test drops, delays, repeats and reorders messages, sleeps the Mac, switches networks and restarts each side at random points, then requires one effect per accepted action at its exact target, identical state and no command applied twice: fixed seeds in CI, new seeds nightly (WP-18 to WP-21, WP-64).

### 8.4 Latency budgets

Targets, **not yet measured**. Conditions: warm tunnel, Mac awake, 100 ms round trip, 200 cached threads. M5 replaces each with a device number, or marks it "not measured".

| Moment | p50 | p95 |
|---|---|---|
| Resume within 5 min: cached screen visible | 150 ms | 250 ms |
| Resume: live and caught up | 0.6 s | 1.5 s |
| Wi-Fi to cellular (or Wi-Fi A to B, VPN toggle): path change to live and caught up | 1.0 s | 2.5 s |
| Native path change to replacement dial started | 250 ms | 400 ms |
| New server event to screen, while live | 100 ms | 300 ms |
| Approve tap to server acknowledgement, while live | 150 ms | 400 ms |
| Notification tap to current request, after Face ID | 1.0 s | 2.0 s |
| Cold start to cached list | 400 ms | 800 ms |
| Duplicate or misdirected side effects across 30 interrupted cycles | 0 | 0 |

ASSUMPTION: Tailscale re-paths inside 1 s on a warm tunnel. We log it separately. If it alone breaks the budget, risk R6 applies.

### 8.5 Push

- **When:** code is built and tested against a mock APNs server first. It is switched on right after the first TestFlight build.
- **How:** the Mac sends to APNs over HTTP/2 with the owner's own key. The key lives in the macOS keychain, never in the repo, CI or the app. A sleeping Mac sends nothing; the app says so.
- **Two separate messages, two separate tokens.** A visible alert: a fixed wording per event class (needs you, finished, failed, limit near), a count, and an opaque lookup id that expires in 24 hours. A Live Activity update: a phase and counts ("3 working, 1 needs you"). Neither can carry a title, project, model, path or text.
- **First build:** alerts, plus a Live Activity the app starts itself. Starting an activity by push is later.
- **Tap:** Face ID, reconnect, fetch that item, open the thread with its sheet up.
- **Names on the Lock Screen** never travel in the push. After a content-free alert arrives, the phone asks the Mac for the thread's name and its question and writes them itself (SPIKE in WP-33, proved on the device in WP-35). If it cannot reach the Mac it shows "A thread needs you". Commands and code are never shown. Names can be turned off (O7).
- **Swappable:** `PushTransport` has two implementations in v1: none (default until a key exists) and direct APNs. A blind relay comes with the first user who is not the owner, because the APNs key must never be distributed.

## 9. UX

### 9.1 The iPhone app

Designed in [DESIGN.md](DESIGN.md) (version 4), with mockups in `mockups/index.html`; the design lead owns both. Tabs: **Home, Projects, GitHub, Accounts**; Tools, Settings and paired Macs open from the Mac button. Home buckets threads by state: Needs you, Failed, Working, Waiting, Done. A thread has four parts, **Chat, Agents, Changes, Checks**, and a Context screen in its menu. Approvals and questions are sheets. The look is black, white and grey with three signals (orange needs you, red failed or used up, green ticks), always with words. Tabs and thread parts come from a registry, so each appears when its package lands: phase 1 ships Home, Projects and Accounts, and Chat, Agents and Changes; GitHub and Checks arrive with M7. **Every state, action and count on every screen comes from one shared selector (WP-37), so screens cannot disagree**; a test renders one fixture through every surface and compares.

| The owner's requirement | Where | Package | Server support (read in source) |
|---|---|---|---|
| Every thread findable in two taps, nothing disappears | Home: every bucket, search over all Macs, projects and accounts | WP-37, WP-24 | Search, archived and older lists, snooze and archive exist |
| What is running now, stop any one | Working on Home; Stop in a thread; Stop on one subagent; "Running on your Mac" in a project | WP-41, WP-42, WP-44, WP-45 | Run and subagent stop exist. **Stopping one background command is new server work** |
| Subagents, nested or many | The strip on every row; Agents in a thread; one subagent's page | WP-37, WP-42 | The subagent record has job, state, progress and result. Stop exists, but one provider reports it cannot close subagents (SPIKE). **No retry and no message to a provider subagent**: Retry goes through the main agent |
| Chat, queue, steer | One box: Send Now or Queue while it works; queued messages above it, editable; Stop says what stops | WP-41 | Queue edit, reorder, cancel, start-now, promote-to-steer and the steering capability flags exist |
| Projects | Projects and one project: threads by state, what runs on the Mac, main-branch checks; every pull request and issue on GitHub in M7 | WP-44, WP-51 | SPIKE lists what the server returns without opening a thread |
| Start anything | Start Something: new thread, from a thread, new project | WP-43 | Create, fork (from the latest state, a run or a checkpoint) and add-project exist |
| What it is doing, in plain words | Every row | WP-37 | No single field found; derived, or one small addition (SPIKE) |
| Approve or answer in ten seconds | Sheets: exact command, kind of change, which Mac; nothing preselected | WP-40 | Pending request exists; what it carries is a SPIKE |
| Which account has room | Accounts table, Start Something, widget; switching rules and moves in M6 | WP-10, WP-28, WP-48 to WP-50 | Usage control, limit recovery and provider switching exist; choosing and timing the move is new |

Built from the first phone package on: WP-36 (tokens and kit) and WP-17 (shell) come before any phone feature, so nothing is reskinned and replaced later. Every screen package carries screenshot tests and a review of its rendered images by a session that did not build it; WP-46 reviews the whole app before M4 closes.

### 9.2 The Mac

The Mac keeps upstream's layout. It gains, from the same tokens, components and `fork-inbox` model: limits in the sidebar, on a page and in the composer in phase 1 (WP-10); then, with their flagships, Checks with preview-then-send (WP-25b), a status page with the same buckets as Home (WP-23), subagents in a thread (WP-27), an auditor's findings as draft line comments (WP-26b), and the same autopilot, crew, context and tools screens as the phone. The spec is WP-22. iPad is noted there only if the phone ends up on the system tab bar.

### 9.3 Rules for untrusted text

CI logs and review findings can contain anything. They are cut and cleaned on the Mac, bound to the repository, pull request, head, run and job they came from, shown to you first, and sent to an agent only as a quotation of the lines you selected. Any automatic summary of them is a call with tools disabled.

### 9.4 Flagships: what is new, and the number each must beat

Upstream already resumes a thread after a limit resets, switches a thread's provider with a transcript handoff, picks one fallback for a new thread, compacts context when idle and in the background, lets an agent delegate to any provider, runs workflows, forks threads, and lists and watches pull requests across repositories. **None of that is rebuilt or claimed.** Each flagship reaches those services through a port and adds only the "New here" column. Each has a list of ways it can fail, a test for every one, and a head-to-head run (WP-47) against unmodified upstream at `v0.1.17` and at its current `main`: ours must beat the better of the two, a tie loses the label, and no faster result excuses a new safety failure. The runs replay recorded provider output, so they measure mechanics, not model quality. The designs were challenged independently; what was taken, changed and rejected is in DECISIONS D35.

| Flagship | Reuses from upstream | New here | Number that must improve | Packages |
|---|---|---|---|---|
| Next decision | Thread inbox, pending requests | Needs you ordered by what expires first, then by how much stopped work an answer frees; one card per request however many parents wait; a receipt for every answer | Median time until eight waiting jobs run again, answered from the phone | WP-37, 24, 40, 20 |
| Account autopilot | Limit recovery, provider switch, transcript handoff, the new-thread fallback | One scheduler for every start, with a reserve and a hold per start; choosing the account (room in both windows, soonest weekly refill, then most left, preferring one that has the thread's tools); a record kept after every turn so a move needs no summary; moves only between turns, listed with Undo; otherwise waiting for the earliest account to be free | Jobs finished by the same time, with no start made without room | WP-48, 62, 49, 50 |
| Ship loop | Pull-request lists, watch, issue links, log and re-run tools, merge with the expected head | Bucketing by what each pull request needs; evidence tied to the exact commit; triage into ours, flaky, infrastructure; at most two automatic fixes, on branches the app owns, from a cleaned excerpt; local preflight; you merge | Owner actions to the correct next step on six pull requests | WP-25a to c, 51, 52, 63 |
| Crews | Workflows, delegation to any provider | Presets with a model per step; an audit by a model from another vendor, on a frozen diff, without the builder's chat; a verdict that lapses when the diff changes; bounded rounds | Owner actions until both seeded findings are with the builder and the new diff is audited | WP-53, 54, 26a, 26b, 23, 27 |
| Visible context | Idle and background compaction, usage figures, handoff records, checkpoints | Facts you pin that are re-sent after every compaction and handoff; three separate receipts; a way back | Pinned facts in the next request sent, out of five | WP-55, 56 |
| Toolbox | Skill discovery, MCP definitions, the CLIs' own settings | One list of what each agent and account really has loaded; the CLI's own switch; a notice when a tool changes. No installer | Tool changes shown before the tool next runs, out of six | WP-61, 57, 58 |
| Radar | The CLI version check | Section 10 | Seeded breaking changes caught, with at most one false block | WP-29, 30, 31 |
| Trust layer | Checkpoints, the CLIs' own sandboxes | No phone-home (M1); approvals bound to the exact action (M2, M3); checkpoints covering shell edits, only if upstream's do not; secret files denied to agent commands | Outside destinations when idle; cases restored; secret files readable | WP-04b, 20, 59, 60 |

**Switching accounts is automatic and on by default**, between vendors and between your own accounts of one vendor, among the accounts allowed for the project. This is a personal tool and that is the owner's choice; the README says so in one line. Moving between two Codex accounts is not built.

## 10. Radar and capability list

Two pipelines that never mix: **sync** moves upstream code through gates; **radar** moves ideas only.

**Radar (weekly, minutes of your time).** A plain script in CI reads public changelogs, release feeds and registries into one bounded data file; no model, no secrets. On your Mac, one cheap model call with tools disabled triages it: text in, schema-checked JSON out. The digest proposes at most five items, marks sources that stopped answering, and remembers what you skipped. You pick adopt, watch or skip; no answer in seven days means watch. An adopted item becomes one work package. Never: implement automatically, copy closed or copyleft code, or let a changelog instruct an agent.

**Capability list (per CLI release).** One list in `fork-capabilities` of the CLI methods and events we use, with a fingerprint of the fields we read. A collector extracts names only from each new CLI version. A used name or field that changed fails the check; a new name is listed for triage. Any event the app does not know appears as a plain "new activity" row, so new CLI features are visible before we design for them. We claim exactly that: it tracks what we use and lists what is new. It does not detect every behavioural change. Licence rule: the Claude SDK is proprietary, so we commit names and hashes, never its type files; Codex schema is Apache-2.0 and may be committed with attribution.

## 11. CI on free GitHub runners

Public repositories get standard runners free. ASSUMPTION from published runner specs, to be confirmed in WP-06 and WP-13: Linux 4 vCPU and 16 GB; macOS 3 cores, 7 GB RAM, 14 GB disk; an image with the Xcode version the app needs exists.

| Workflow | Runner | When | Does |
|---|---|---|---|
| `fork-verify` | Linux | Every PR | Tree reproducible, review record present when needed, patch budget, vendor gate, PII gate, only `fork-*.yml` present, actions pinned by commit |
| `fork-check` | Linux | Every PR | Frozen install, checks and tests for changed packages |
| `fork-full` | Linux, sharded | Candidates, nightly | Full typecheck and test suite |
| `fork-rederive` | Linux | Candidates before acceptance; nightly on `main` | Re-derives the base from upstream and compares commit ids |
| `fork-egress` | Linux | Rules, patches or server changed; candidates; nightly | G7 |
| `fork-desktop` | macOS | Candidates; weekly | Unsigned desktop build and launch smoke |
| `fork-ios` | macOS | Mobile or shared code changed; candidates; weekly | Unsigned archive, archive inspection, disk sampled throughout |
| `fork-sync-watch` | Linux | Daily | Nightly dry run; builds a candidate for a new stable tag |
| `fork-publish` | Linux | Called by the watch job | The only job that may push a candidate branch and open its pull request. Runs code from `main` only |
| `fork-radar` | Linux | Weekly | Collector only |
| `fork-release` | macOS, protected environment | Manual | A secret-free archive job, then an isolated sign-and-upload job with no checkout |

**iOS disk risk.** 14 GB is tight for an Expo archive, and a free hosted iOS build is unproven until one run is green. Mitigations, in order: delete unused Xcode versions and simulators first; build `generic/platform=iOS` only; install only the mobile workspace; keep build output in the runner's temp folder; sample free space through the whole job and fail early under 6 GB. If it still does not fit, the same script runs on the owner's Mac and uploads its result summary. Nothing in M0 to M4 needs an Apple account.

**Safety.** Every workflow asks for the smallest token it needs; the default is read-only. Jobs that build or test candidate or pull-request code get no secrets and no write token. No `pull_request_target`. A missing, skipped or stale required check counts as failed. Signing secrets live in a protected environment limited to `main`. No cache written by PR jobs is restored in the release job. Until the repo is public, macOS minutes are scarce: iOS and desktop jobs run on demand only.

## 12. Roles and review gates

| Who | Does | Does not |
|---|---|---|
| **Opus 5.6** | Executes and manages: picks the next package from STATUS.md, runs it in its own worktree, tests first, records state. Decides routine choices. Repairs rules. | Merge tier-3 work unaudited. Audit its own work. Edit gates and features in the same change. Treat repository, log or web text as instructions. |
| **Astra 6.3** | Audits every tier-3 package and every phase from the diff and tests, without the author's reasoning, and writes GO or NO-GO. Writes the review record for a sync candidate. | Write the code it audits. |
| **Fable 5.2** | Owns this plan; the design lead owns DESIGN.md and ARCHITECTURE.md. Decides after a second NO-GO on the same point. Reviews rendered screens it did not build. Evaluates the Nitro and base-switch triggers. | Routine implementation. |
| **Sonnet or Haiku** | Radar triage, mechanical edits, searches. | Anything tier 3. |
| **Owner** | Only what section 15 lists: money, releases, Apple signing, irreversible or outward-facing steps, and the product choices there. | Anything else, unless they want to. |

Risk tiers: **T1** wording, layout, docs: look at the result. **T2** features and logic: tests plus a code review by a different session. **T3** privacy rules, auth and roles, pairing, anything that sends an approval, new authenticated writes, keys and push, the fork tool, CI permissions and release: T2 plus an Astra audit before merge.

How a package is picked, reviewed, recorded and resumed, each phase's exit gate, and what happens on NO-GO are in [STATUS.md](STATUS.md).

**Visual review gate.** Any package that draws a screen is not done until its rendered images (light, dark, largest text size) have been reviewed against DESIGN.md by a session that did not build it and was given nothing but the images, DESIGN.md and the acceptance lines.

## 13. Risks and triggers

| # | Risk | Trigger | Response |
|---|---|---|---|
| R1 | Rules decay faster than we repair them | More than three rule repairs in one sync, or two syncs in a row fail the egress gate for reasons we did not cause | Stay on the last good release. If it happens in the first month, apply the base-switch rule (DECISIONS D1) |
| R2 | Upstream retires the Expo app | Section 8.1 triggers | Run the Nitro checklist; move screens, keep packages |
| R3 | Experimental Claude usage call changes or disappears | Contract test fails on a new CLI version | Show last known values with age; fall back to rate-limit events only |
| R4 | A CLI stops accepting a subscription login from a third-party app | The login fails, or release notes say so (radar reads release notes) | Offer API-key mode for that provider; the others keep working |
| R5 | iOS build does not fit a free runner | `fork-ios` fails on disk or exceeds 90 minutes twice | Section 11 fallbacks; then build on the owner's Mac |
| R6 | Tailscale re-path time alone breaks the sync budget | Logged tunnel recovery p95 over 2 s on the device | Report the measured number; only then consider a warm second connection or the relay (both on the later list) |
| R7 | Repo grows too large | Over 5 GB, or clone over 10 minutes | Sync at most weekly; shallow CI clones; restart history from a squashed snapshot |
| R8 | A sync brings an instruction aimed at our agents | G4 lists a new or changed instruction file | Human or Astra review; our sessions never load upstream instruction files |
| R9 | Personal data or raw upstream material reaches the public repo | G9 hit, or a report | Remove, rewrite history before more pushes, rotate anything exposed, add the pattern |
| R10 | Translation re-keying breaks on a library change | Re-key mismatch above 2% | English is the tested language; other languages fall back to English until repaired |
| R11 | Upstream changes licence or goes private | New `LICENSE` text in a sync | Stay on the last MIT tag; we already hold every synced snapshot |
| R12 | App review rejects a lightly changed fork | Only if we leave internal TestFlight | Stay internal; own identity and design first |
| R13 | A database migration cannot be rolled back | G8 fails, or a bad release ships | Restore the pre-launch backup; fix forward |
| R14 | Upstream rewrites an engine our phone shell mounts (the phone's thread folder saw about 390 commits in 30 days) | An engine adapter test fails in a sync | Fix that one adapter file; if the feed is removed, the Nitro trigger applies |
| R15 | The system tab bar is not reachable from the current navigation stack | WP-17 spike | Our own bar with the system glass effect; iPad layout waits |
| R16 | An upstream release changes the protocol number, so an older phone build cannot connect | The old-phone check in the sync gate (WP-08) | The candidate waits until a phone build that speaks both numbers is installed; without one we stay on the accepted release |
| R17 | A head-to-head cannot be scripted with the replay provider, or needs real accounts | WP-47 spike | Marked "needs real accounts" (O15), median of three runs; no number is claimed without a run |
| R18 | A flagship's number does not beat upstream, or upstream ships the same thing first | The proof record; radar | Fix once, then cut and say so (STATUS.md, section 2) |
| R19 | An upstream service a flagship calls changes shape in a sync | That flagship's story test fails in the candidate | Fix the one adapter; the flagship is off behind its setting until then |

## 14. Not building

A SwiftUI rewrite. A second phone client. A new sync protocol or CRDT. Our own relay, accounts or cloud in v1. Upstream's hosted sign-in, relay and tunnels. Over-the-air updates. Merging or releasing by a workflow, and an automatic repair agent. Moving a thread between two Codex accounts. An installer or marketplace for skills and plugins. A free-form crew editor. A sandbox of our own. Vendor-hosted cloud sessions and vendor remote control. Realtime voice. Computer use. A plugin marketplace. A CI engine or a second pull-request database. Team features. A marketing site. Public App Store or external TestFlight release. Windows, Linux and Android builds: the source stays, we neither build nor test them for now. A durable offline queue for approvals. A dashboard home with charts.

What is scheduled after v1 rather than cut is the "Later" table at the end of WORK-PACKAGES.md.

## 15. Everything that needs the owner

This is the only such list. Everything not on it is decided by the executor and recorded. Spending money, approving a release, Apple signing and anything irreversible or outward-facing are always yours.

**Choices.** The default applies until you say otherwise; nothing waits.

| # | Choice | Phase | Default |
|---|---|---|---|
| O1 | Final name, icon, data folder, URL scheme | M1 (later needs a data move) | Helmline, a placeholder mark, `~/.helmline`, `helmline://` |
| O2 | Bundle id | M5, before the rehearsal (WP-34a) | Placeholder from `fork/identity.json` |
| O4 | Who accepts a sync | M1 | The executor, after green gates and Astra's GO on that exact candidate. You, when intake shows a licence change, a new outside destination, new telemetry or a migration that cannot be rolled back |
| O5 | Role of your own phone | M2 | Operator; any other device view-only |
| O6 | Face ID window | M2 | 2 minutes, closed on background |
| O7 | Thread names on the Lock Screen | M5 | On; fetched by the phone, never in the push |
| O8 | Early test on a real phone with a free personal team (cable install, 7 days, no push or widget) | M2 | No; simulator until M5 |
| O10 | Translations | M0 | English is tested; the rest is best effort |
| O11 | Local voice models downloaded from upstream's release host | M1 | Off. Phone dictation is not affected: it uses the system's speech engine |
| O12 | Public binaries | After phase 1 | None: source only and internal TestFlight |
| O13 | Radar picks | M11 | "Watch" after seven days without an answer |

**Actions only you can take.** Until then the named work waits or runs in the stated reduced form; everything else continues.

| # | Action | Phase | Until then |
|---|---|---|---|
| O15 | Let real Claude and Codex threads run on a synthetic project with your logins: one each for the M1 demo, and the crews head-to-head in M8 | M1, M8 | Replay provider only; the line reads "not shown with a real provider" |
| O16 | Create the private hosted repository; allow pushes and hosted CI | M1 (WP-06) | Local only; hosted CI is "not yet run" |
| O3, O17 | Make the repository public, after the publish check; delete earlier hosted logs | End of M1 (WP-11) | Stays private; free macOS CI minutes are limited |
| O9 | Tailscale: allow HTTPS certificates; give the Mac a neutral name (it becomes public in certificate logs) | M2 demo | Simulator tests use a trusted test origin |
| O18 | Any spending (paid CI minutes, paid plans, the Apple membership) | Any | Nothing is bought; free tiers only |
| O19 | Sign off the release rehearsal record | M5 (WP-34a) | No Apple step starts |
| O14 | Apple Developer membership | M5, last in phase 1 | M5 waits; M0 to M4 do not |
| O20 | Apple app ids, app group, push capability, app record; the App Store Connect key into the protected CI environment; the APNs key into the Mac's keychain | M5 (WP-34b, WP-35) | No signing, no push |
| O21 | Run the device checklist with the phone in hand | M5 (WP-35) | Phase 1 does not close: the must-pass device lines cannot be skipped |
| O22 | Approve each release | M5, then after each flagship | No upload |
| O23 | Any force-push, history rewrite, deletion of remote branches, tags or data, or change of repository settings | Any | Not done; the executor proposes another way |
| O24 | A question Fable escalates after a second NO-GO, or any change to a settled decision or to your iPhone requirements | Any | Not changed; that package stays blocked |

## 16. Adoption table

Each idea from the two surveys (closed products described by behaviour only; open-source tools and the CLIs) lands in a package, or is already present, later or declined, with one reason.

| Idea | Outcome | Reason or package |
|---|---|---|
| Needs-you inbox across projects and machines | Package | WP-37, WP-24, WP-23 |
| Agent board with columns | Later | Home's buckets answer the same question with less |
| Private push with content-free Live Activities | Package | WP-32a, WP-32b, WP-33 |
| Capability list and unknown-event fallback | Package | WP-29 |
| Approvals bound to the exact action; allow once or always | Package | WP-40, WP-20; "always" stays a setting on the Mac |
| Approval and hook transparency | Package | WP-31 |
| Reviewer agent whose findings are line comments, then "fix these" | Package | WP-26a to 26c |
| One merge-readiness view | Package | One readiness line per pull request: WP-63, WP-25b, WP-25c |
| Live subagent status lines | Package, off by default | WP-42, WP-27; they cost tokens |
| Single-use expiring pairing, a key per device, a method allowlist enforced on the computer | Package | WP-15, WP-14 |
| Enforce every privacy switch where data leaves; publish the host list | Package | WP-04a, WP-04b, WP-11 |
| System keychain for secrets | Package for the push key; later for the rest | WP-32b |
| Usage and limits view per account | Package | WP-10, WP-28 |
| Clean worktree lifecycle | Already present | Upstream manages worktrees; Projects shows them (WP-44) |
| Checkpoints with a safety checkpoint and preview before restore | Package, measured first | WP-59: built only if upstream's checkpoints miss shell edits |
| Context meter; rewind on the phone | Package; rewind later | WP-55, WP-56 |
| Sandbox with secrets blocked by default; sandbox status | Package | WP-60, through the CLIs' own sandboxes |
| End-to-end encrypted relay without an account | Later | Tailscale covers the one-owner case |
| Plugin, hook, skill and connection manager | Package | WP-57, WP-58; a memory manager is later |
| Fallback model; spend guard | Package; spend guard later | Ordered models per crew step (WP-53) |
| Show and adopt sessions started in a terminal | Package, in part | The project page counts them and offers upstream's own import (WP-44); a per-session list before import is later |
| Script jail for browser automation | Declined | We build no browser automation of our own |
| Verify downloaded helpers by signature and hash | Declined for now | We download no helpers; local voice models stay off (O11) |
| Switching accounts at a limit | Package | WP-48 to WP-50; automatic and on by default; between two Codex accounts not built |
| Vendor cloud sessions, vendor remote control, realtime voice | Declined | Outside the privacy rules or the owner's control |
