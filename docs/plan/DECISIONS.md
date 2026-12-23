# Helmline decisions

Each entry: what we decided, the evidence, what we rejected, and what would change our mind.
Evidence labels: **measured** = an experiment was run on upstream's history. **source** = read in upstream's source at the pins named in WORK-PACKAGES.md. **assumed** = not tested yet.
Nothing here was built, installed or run unless it says "measured". Companion files: [PLAN.md](PLAN.md), [WORK-PACKAGES.md](WORK-PACKAGES.md), [DESIGN.md](DESIGN.md).
Version 3, 2026-12-23: revised after an independent plan audit and a build proof, then after the rulings on the flagship challenge and on the app audit (D38). Revised entries say so. D28 to D30 are new. Phone entries follow design version 4 (DESIGN.md, owned by the design lead). D31 to D34 cover the flagship features; D35 records the rulings on their independent challenge, D36 the architecture rules and the measured cost of a hook. How the plan is executed and audited is in [STATUS.md](STATUS.md); results of spikes are recorded at the end of this file.

## Summary

| #   | Decision                                                                                                                                               | Status                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| D1  | Base is T3 Code, with a written rule for switching base                                                                                                | Settled by owner                                 |
| D2  | The generated tree is committed; the repo is not overlay-only                                                                                          | Decided here                                     |
| D3  | Sync by scripted transform from clean stable tags, not merge or rebase                                                                                 | Settled, measured                                |
| D4  | Two edit mechanisms: rules for identity, privacy and replacements; captured patches for seams. No overlay layer                                        | Revised after audit                              |
| D5  | Squashed snapshots in a standalone repo; each base is a pure commit kept as an immutable tag                                                           | Revised after audit                              |
| D6  | Follow stable tags 48 hours after they are first seen; nightlies are dry runs                                                                          | Revised after audit                              |
| D7  | A sync only opens a candidate. It is accepted after green gates and an independent audit of that exact candidate. No workflow merges or releases in v1 | Revised after audit                              |
| D8  | Phone client is the Expo app for v1, with our own shell inside it (D28)                                                                                | Settled by owner                                 |
| D9  | Transport is Tailscale Serve HTTPS                                                                                                                     | Settled by owner                                 |
| D10 | Monitor or Operator at pairing, tested against a hand-written matrix; Face ID at final transmission, as a gate in this app                             | Settled, revised after audit                     |
| D11 | Push goes from the Mac straight to APNs, content-free, in two separate envelopes                                                                       | Settled, revised after audit                     |
| D12 | A 30-second resend of the exact frozen operation, not an offline queue; unknown outcomes are shown as unknown                                          | Revised after audit                              |
| D13 | Fix network switching through the wakeup stream                                                                                                        | Decided here, assumed                            |
| D14 | Telemetry is removed with three locks, not a changed default                                                                                           | Decided here                                     |
| D15 | Limits come from the installed CLI; token-reading calls are removed and the identity helpers kept                                                      | Settled, revised after audit                     |
| D16 | Our code has brand-neutral names; upstream's internal names stay                                                                                       | Decided here                                     |
| D17 | Prune non-product folders; move upstream's agent instructions aside                                                                                    | Decided here                                     |
| D18 | Our own database file and HTTP prefix                                                                                                                  | Decided here                                     |
| D19 | One shared selector gives every screen its states, actions and counts; three typed feeds join it                                                       | Revised after audit and redesign                 |
| D20 | Radar moves ideas only; triage runs locally                                                                                                            | Decided here                                     |
| D21 | Capability tracker commits names only; unknown events get a generic row                                                                                | Decided here                                     |
| D22 | Free standard runners, our workflows only                                                                                                              | Decided here                                     |
| D23 | Translations are best effort                                                                                                                           | Default, owner may change                        |
| D24 | Public after M1, behind a personal-data gate                                                                                                           | Default, owner may change                        |
| D25 | Apple membership, keys and app record come last in phase 1                                                                                             | Settled by owner; placement revised              |
| D26 | Reuse MIT and Apache code with notices; nothing else                                                                                                   | Settled by owner                                 |
| D27 | The egress capture is the privacy test; the text gate is not enough                                                                                    | Decided here                                     |
| D28 | Phone: our own shell and core screens inside `apps/mobile`; upstream's feed, diff and terminal kept as engines                                         | Decided here, source                             |
| D29 | One remote-media policy for web and phone: nothing outside loads until tapped                                                                          | Decided after audit                              |
| D30 | The public history starts clean and every push passes a publish check                                                                                  | Decided after audit                              |
| D31 | Account autopilot: one scheduler, fixed rules, moves only between turns, automatic and on by default                                                   | Rules set by owner; revised by the rulings (D35) |
| D32 | A flagship reuses upstream's services, says what is new, and must beat the better of upstream `v0.1.17` and `main` on one number or be cut             | Decided; revised by the rulings                  |
| D33 | A crew's audit is done by another vendor's model on a frozen diff, without the builder's chat                                                          | Decided; revised by the rulings                  |
| D34 | Phase 1 ends on the owner's iPhone; flagships follow in a fixed order                                                                                  | Order set by owner; two adjustments recorded     |
| D35 | Rulings on the independent challenge of the flagships: what was taken, changed and rejected                                                            | Settled by the owner and the coordinator         |
| D36 | ARCHITECTURE.md binds all owned code; how the seams meet it; what a hook costs per release                                                             | Settled; four readings recorded                  |
| D37 | Rulings on the foundation audit: what changes in M0, WP-08 and WP-09                                                                                   | Settled                                          |
| D38 | Rulings on the app and flagship audit: what changes in M1 to M11                                                                                       | Settled                                          |

---

## D1. Base is T3 Code, with a switch rule

**Decision.** Fork T3 Code. Switch to Paseo if, in the first month, either (a) rebrand and privacy edits cannot be kept to a small, stable set of rules, or (b) two syncs in a row fail the egress gate for reasons we did not cause.

**Evidence.** Source: T3 Code has the deepest Claude and Codex adapters seen in the survey, a shipping phone app with Live Activities and widgets, pull-request review, an offline outbox and a resumable connection runtime. Its privacy problems are a short, located list of defaults and endpoints. Tailscale already gives it an encrypted route with no vendor service.

**Rejected.** Paseo (Apache-2.0): already account-free with an end-to-end encrypted relay and about one sixth of the monthly commits, but far less CLI depth and no Live Activities. Other open projects were larger, further from wrapping the CLIs, or split across several repositories.

**Changes our mind.** The rule above. To keep the exit cheap, our logic lives in `packages/fork-*`, not inside upstream files.

## D2. Committed generated tree, not an overlay-only repo

**Decision.** `main` contains the full generated product tree plus our code. CI proves on every pull request that the tree equals `base + patches + owned paths`, and that re-capturing from the tree reproduces the patch files.

**The two options.**

|                                              | Committed generated tree (chosen)                                                | Overlay-only repo, tree generated in CI         |
| -------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------- |
| Start working                                | Clone, install, run                                                              | Clone, fetch upstream, generate, then install   |
| Agent in a fresh worktree                    | Reads and edits real files at once                                               | Has no product source until it generates one    |
| What ships is visible                        | Yes, in the repo and in every diff                                               | Only by running the generator                   |
| Audit of a risky change                      | Auditor sees the real resulting files                                            | Auditor sees rules and must trust the generator |
| Depends on upstream staying available        | No, every synced snapshot is ours                                                | Yes, on every build                             |
| Hand edits to upstream files                 | Possible, caught by `./fk verify`                                                | Impossible by construction                      |
| Repo size                                    | Grows roughly 10 MiB per sync (measured: 14 snapshots 187 MiB, first one 55 MiB) | Tiny                                            |
| Sync pull request                            | Thousands of files; reviewed by report                                           | A pin change and rule fixes                     |
| Search, blame and bisect across our releases | Work                                                                             | Need two generated trees                        |

**Evidence.** The product is built by agent sessions in worktrees, often many at once; that is the daily cost to optimise, and it is paid on every session, while repo size is paid slowly. A privacy fork is more convincing when anyone can search the shipped source for a host name. Measured: the transform is deterministic (same tree hash on repeat runs), so reproducibility can be checked mechanically. An independent review also warned that with a build-time transform "source can differ from shipped behaviour"; committing the result answers that.

**Rejected.** Overlay-only: cleaner in principle and immune to drift, but it makes every session start with a network fetch, hides what ships, and ties our build to upstream's availability and licence staying as they are.

**Changes our mind.** The repo passes 5 GB or clones take over ten minutes and a history restart does not fix it; or `./fk verify` proves unreliable in practice; or outside contributors keep tripping over generated files.

## D3. Scripted transform, not merge or rebase

**Decision.** Never merge upstream. Regenerate from each clean stable tag.

**Evidence (measured by replay: 13 stable release steps over 8 weeks, plus one step to `main`).** Conflicted files:

| Approach                                              | Conflicted files                                          | Vendor identifiers that arrived with no conflict   |
| ----------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| Small patch (28 files), merge                         | 44 over the 13 stable steps; 46 with `main`               | Not a full rebrand: about 6,900 brand lines remain |
| Full rebrand (666 files), merge                       | 568 over the 13 stable steps; 589 with `main`             | about 6,100 brand lines and 174 ids or endpoints   |
| Full rebrand, rebase with recorded resolutions        | 587 with `main`; the recorded resolutions matched nothing | Same                                               |
| Scripted transform, rules frozen at the first release | 0 Git conflicts (there is no merge)                       | 0                                                  |

No release merged cleanly even with the small patch. The dangerous case was not a conflict but a clean merge that added a new app with a hardcoded key. The zero is about Git merge conflicts only. The transform's rules still broke: about one repair a week (new breakage on 8 of 56 daily nightlies).

**Rejected.** A long-lived merge fork with small seams, proposed by the independent review before these measurements existed. It preserves shared history but cannot deliver a full rebrand, which upstream's trademark policy requires for distribution.

**Changes our mind.** Upstream centralises its identity and service endpoints so that a rebrand is configuration only; then a thin merge fork becomes cheaper. Or rule repairs exceed the budget in risk R1.

**Limits.** The replay parsed files; it did not install, build or run anything. The snapshot script ran on two nightlies, not the whole matrix. Replaying feature patches across releases is unmeasured. A later build proof (measured, `main` only): transform 16 s, 1,115 files changed, 0 rule failures, frozen install, format, lint and types green after three small fixes, server ready in about 12 s. WP-03 repeats it on the stable pin.

## D4. Rules for identity, privacy and replacements; captured patches for seams

**Decision (revised after audit).** Two mechanisms with different owners, and no third.

- **Rules** (`fork/rules/`): names, ids, hosts, defaults, pruning, and whole-file replacements such as icons and wordmarks. They run on raw upstream when the base is built and fail closed. Critical rules state the exact text before and after, not just a minimum hit count. Audited.
- **Patches** (`fork/patches/`): one file per upstream file we hook into, at the same relative path, always written by `./fk capture`, refreshed three-way at sync. Budget: 20 files, 150 lines (assumed, tuned after M1).
- Every path has one owner class: owned, derived or upstream. The check is a round trip: tree equals base plus patches plus owned paths, and re-capture reproduces the patches.

**Evidence.** Measured: broad literal replacement survived upstream churn better than line-anchored edits, and mapping the vendor domain to a `.invalid` name made missed URLs fail closed. Measured: one-line registration edits in hot files conflicted rarely (0 to 3 times in 14 steps per file). Source: the registration points are few (`server.ts`, the sidebar, the command palette, the phone's navigation stack).

**Rejected.** Everything as rules: day-to-day feature work would mean writing regular expressions. Everything as patches: privacy edits would not fail closed and would drift silently. Several named patches per file: capture would need to guess which patch a change belongs to. A separate overlay layer applied after the base (version 1 of this plan): the audit showed it left upstream's artwork in the base history, which a public repo would republish, and gave some paths two owners. "Detect hand-edited patches": a canonical patch cannot show who wrote it, so the check is round-trip equality.

**Changes our mind.** The patch budget is exceeded by real needs twice; then upstream needs a proper extension point and we should propose one upstream.

## D5. Squashed snapshots, a standalone repo, pure base commits

**Decision (revised after audit).** The public repo is standalone (not a GitHub fork) and holds one commit per accepted sync. Each base is a **parentless commit that is a pure function of its inputs** (upstream commit, tool, rules, identity), with a fixed bot author and the upstream commit's date, stored as an immutable tag `base/<digest>`. There is no moving `base` branch. Upstream is read with `git archive`, so no upstream commit, author or raw tree enters this repo. Full upstream history stays in a private maintainer clone.

**Evidence.** Measured: upstream's `main` history is about 1.1 GiB and grows about 650 MiB in 51 days; it would republish about 23,000 commits, some hundreds of which contain user mentions or issue-closing words that would act on our repo. The transform compares against the clean tag, so it needs no merge base. Audit: a base branch that moves, or a base commit with a parent or a fresh timestamp, has a different id for the same tree, cannot be fetched reliably by a fresh checkout, and lets a candidate choose the base it is checked against.

**Rejected.** Recording the upstream commit as a second parent (tested, works): gives blame into upstream but republishes its whole history. A moving `base` branch (version 1 of this plan): see the audit evidence above.

**Changes our mind.** We want to send changes upstream regularly; then shared ancestry is worth the size.

## D6. Stable tags after a 48-hour soak

**Decision (revised after audit).** A stable tag (plain `vMAJOR.MINOR.PATCH` only) becomes a draft candidate when it is first seen and a ready one 48 hours later, if it still points at the same commit. The draft's creation time is the first-seen record, so no separate ledger is kept. Dry-run the newest nightly daily. Pin commits, not tag names. The first pin is written by hand and reviewed.

**Evidence.** Measured: the median gap between stable releases is 3.6 days, and one release followed another by 0.4 days. Stable tags are lightweight and unsigned. Every stable tag is a commit on `main`.

**Rejected.** Following `main` or nightlies: about 330 commits a day. Syncing weekly regardless of tags: longer exposure to fixed bugs for no gain.

**Changes our mind.** A security fix needs to land faster: it skips the soak, never the gates.

## D7. A sync opens a candidate; nothing merges unattended

**Decision (revised after audit; replaces "clean syncs merge by themselves").** In v1 nothing merges or releases unattended. A sync builds a candidate branch and a pull request. Intake and gates run from the last accepted `main`. The raw upstream change is classified before pruning; changed scripts, workflows, dependencies, native code and new outbound calls need a review record tied to the exact candidate. Jobs that build candidate code hold no secrets and no write token. A candidate is accepted when its gates are green and Astra 6.3, which wrote none of it, has audited that exact candidate id and written GO; the executor then promotes it. A candidate whose intake shows a licence change, a new outside destination, new telemetry or a migration that cannot be rolled back goes to the owner. The owner approves every release.

**Evidence.** Audit: a new source file can call an existing network client with a run-time endpoint; rule counts still match, no report category changes, and a server-side capture stays green when the call runs only on the phone or after an unexercised action. Under the old default that change would have merged by itself. A public workflow also cannot promote safely with a write token in a job that runs candidate code.

**Cost.** An audit roughly twice a week, and the owner's look when intake asks for it.

**Note.** The audit resolution reads "no unattended merge or release; the owner approves releases". The owner later asked that everything except money, releases, signing and irreversible steps be decidable by the executor. Both hold here: no workflow merges, a different model audits each candidate, and the owner can take every acceptance back with O4.

**Rejected.** Automatic merge when every gate is green (version 1). An automatic repair agent: the manual repair loop has to work first.

**Changes our mind.** Several real syncs accepted by hand with the review record adding nothing: then automatic merge is reconsidered as a new decision.

## D8. Expo app for v1

**Decision.** Ship `apps/mobile`, with our own shell and core screens inside it (D28). Keep `apps/mobile-nitro` in the tree, transformed and gated, but do not build or ship it. No work is scheduled for a move.

**Evidence.** Source: the Expo app ships today and renders with no cloud configuration; the Nitro app hardcodes production cloud values in one file, depends on young UI packages carrying patches of over 200 KB each, and calls itself a trial. Both share `packages/client-runtime`, where the sync logic lives. Upstream says Nitro will replace the Expo app.

**Rejected.** Nitro first (the mobile research lane's recommendation): it is where upstream is going, but it adds risk before anything runs. A SwiftUI rewrite: over 200,000 lines of UI and a protocol to chase.

**Changes our mind.** The triggers in PLAN section 8.1. The move is cheaper the more of our logic lives in `packages/fork-*`.

## D9. Tailscale Serve HTTPS

**Decision.** The phone reaches the Mac at the Mac's tailnet HTTPS name. The server stays on loopback.

**Evidence.** Source: upstream already checks Tailscale state, starts the Serve mapping and pairs at the HTTPS name; a token paired over HTTPS is never sent over plain HTTP. WireGuard covers the path; TLS ends on the Mac.

**Rejected.** Upstream's hosted tunnel (TLS ends at a third party; needs their account). Plain LAN HTTP (no identity, no cellular). Building our own relay now (operations, abuse handling, key recovery).

**Changes our mind.** A second user who will not install Tailscale; or the device name appearing in public certificate logs is unacceptable. Then build the encrypted relay.

## D10. Roles at pairing; Face ID at final transmission

**Decision (revised after audit).** Monitor (read scopes) or Operator (plus operate and source-control write) is chosen on the Mac before the code is shown; the phone shows what was granted. The server enforces it, and the tests check it against `fork/gates/role-effects.json`, a hand-written list of allowed effects that is independent of the server's own scope table and denies anything unlisted. Face ID opens a 2-minute window. The gate sits at the last step before a privileged message leaves the phone and covers every such path: RPC, HTTP writes, pull-request writes, workflow stop, outbox flush, resend, notification actions. The promise is worded "this app asks for Face ID"; the server's role check is the real boundary.

**Evidence.** Source: pairing accepts explicit scopes; the server maps every RPC to a required scope; upstream's own security notes say the operate scope is close to shell access. No biometric gate exists in the phone app today. Audit: a single choke point over thread commands would miss HTTP writes, pull-request writes, workflow stop and the outbox; and a test that reads the scope table only proves the table agrees with itself.

**Rejected.** Read-only by default with Mac approval for each upgrade: the owner asked to control agents from the phone. One all-powerful role (upstream's default pairing). Letting the phone pick its own role.

**Changes our mind.** The exact Monitor scope set comes from the WP-14 spike. A server-verified step-up replaces the client gate when its protocol is designed.

## D11. Push from the Mac to APNs

**Decision (revised after audit).** The Mac sends to APNs with the owner's key over HTTP/2. There are two separate envelopes with two separate tokens: a visible alert (a fixed wording per event class, a count, an opaque id) and a Live Activity update (a phase and counts). The first build ships alerts plus an activity the app starts itself; starting an activity by push is later. The sender sits behind an interface with two implementations in v1: none and direct APNs.

**Evidence.** Source: without upstream's relay there is no background push at all; the relay's sender code is MIT and small; the Mac must be awake to produce events anyway. Upstream's relay receives project and thread titles; ours sends none.

**Rejected.** Self-hosting upstream's relay (six external services). A blind worker now (needed only when someone other than the owner uses the app, because the key must never be distributed).

**Changes our mind.** The first non-owner user.

## D12. Frozen-target resend, not an approval queue

**Decision (revised after audit).** At the tap, the client freezes the environment, thread, run or child, pending request id and command id. For at most 30 seconds, from memory, it may resend that same operation, only after it has caught up and only while that request is still pending. It never looks up "the latest run" again, including for Stop. After any uncertainty it asks for the receipt and shows "Outcome unknown" until it has one. The 30 seconds is a client resend deadline, not a server promise. Taps are accepted while the screen says Updating or Reconnecting and disabled once it says Offline.

**Evidence.** Source: these commands are not queued today, so a tap during a gap fails; the server treats command ids as idempotent. Audit, source: the client resolves the current run when it sends, so a retried Stop could stop the next run, and a lost acknowledgement after the server committed would be reported as a failure.

**Rejected.** A durable outbox for approvals: a late approval can fire against a situation the owner no longer sees. "Sent or not sent" as the only two states: sometimes the truth is that we do not know yet.

**Changes our mind.** The story and property tests in WP-20 find any schedule that applies a command twice, late or to another target.

## D13. Network switching through the wakeup stream

**Decision.** A native path monitor in our code feeds the existing wakeup stream so the supervisor runs its replacement race on any path change.

**Evidence.** Source: the replacement race runs only for resume wakeups, on a 150 ms timer; a `network-changed` wakeup probes the old socket for 3 or 15 seconds, beside a separate 500 ms silent-socket check with a 2.5 s floor for remote hosts; a live frame cancels a replacement; the phone's path signal compares interface type only; the wakeup stream is supplied by the app's platform layer, so it is an injection point we own.

**Assumed.** That emitting the resume-probe wakeup has no unwanted side effect. WP-19 tests it in a harness. Fallback: a one-line patch.

**Rejected.** Editing the supervisor's logic directly (a 2,000-line file with 19 commits in 30 days).

**Changes our mind.** The harness shows reconnect storms, a healthy socket being replaced, or lost updates. A warm second connection is not built unless device numbers ask for it.

## D14. Three telemetry locks

**Built differently (WP-04a, 2026-12-23).** The owner uses this alone and asked for less caution. Usage data has no address and no key, and without a key nothing is sent whatever a setting says. Trace exporters stay: they send only to an address the owner sets. The details a client adds to the socket address stay: they reach the owner's own Mac and nothing passes them on. The list of what leaves is in [PRIVACY.md](../fork/PRIVACY.md), and `./fk egress` checks it.

**Decision.** Default off, resolver locked off, vendor host unresolvable. Also remove the analytics parameters clients add to the socket URL. Revised after audit: trace, metric and log exporters are forced to no-op where they are constructed, whatever the environment, bootstrap or saved settings say, and the tests use a local sink that must receive nothing.

**Evidence.** Source: analytics are on by default at a minimal tier, are not controlled by build configuration, and a source build still sends them; a changed default does not override a saved choice; every opt-in path flows through one resolver function. Measured: a default-off rule broke once in 8 weeks while the host mapping kept failing closed. Audit, source: exporter endpoints are read from the environment and bootstrap in the server's configuration, outside the analytics resolver. At the stable pin the default is a boolean with a batch sender; the tiers exist only on `main`.

**Rejected.** Changing the default only. Deleting the analytics code (large patch in a file that changes often).

**Changes our mind.** Upstream adds a second sender that bypasses the resolver; the egress capture would show it.

## D15. Limits from the installed CLI; no token calls

**Built differently (WP-04a, 2026-12-23).** Upstream's readers for account limits stay as they are for every provider, since the owner wants limits always in view and uses only their own logins. WP-10 adds the CLI route where a reader is missing or breaks.

**Decision (revised after audit).** Claude limits come from the installed CLI through the SDK's usage control and rate-limit events, behind our adapter. In the reset-credit file, only the code that reads a login token and calls the vendor API is removed; the account-identity helpers stay. "Use reset" hands over to the official CLI. The same rule applies to every provider: our process does not read a login token to call a vendor API itself. Limits remain first-class on Mac, phone and widget.

**Evidence.** Source: the usage control is what upstream's provider already uses for limits. The reset-credit reader returns before any file access on macOS, and upstream's user guide says Claude resets are unavailable for macOS keychain logins. Audit, source: the Claude driver and the skills loader import account-identity helpers from that same file, so replacing the whole file with a stub (version 1) would have broken the limits it was meant to protect. The vendor's published terms ask third-party tools not to handle subscription tokens (an engineering reading, to be confirmed with the vendor).

**Assumed.** That the official CLI's rate-limit options command offers banked resets for the selected account. SPIKE in WP-10.

**Rejected.** Keeping the token-reading path on other platforms. Stubbing the whole file.

**Changes our mind.** The usage control is removed from the SDK: then show rate-limit events only, with their age.

## D16. Brand-neutral names for our code

**Decision.** Our folders and packages are `fork/`, `packages/fork-*`, `apps/*/src/fork/`. The brand is written once, in `fork/identity.json`. Upstream's internal names (`@t3tools/*`, `T3*` modules) stay. Two names are shared with an upstream install on the same Mac and are therefore renamed: the `T3CODE_*` environment prefix and the `t3` command (revised in WP-02).

**Evidence.** The name is a working name. Measured: internal identifiers are numerous and renaming them would turn most of the tree into rule output. Users rarely see them; the audit found one place where a variable name is displayed, and such places get a wording rule. **Measured in WP-02:** upstream exports `T3CODE_CLI_PATH`, `T3CODE_THREAD_ID` and others into every agent's shell. Our app started from such a shell would use upstream's command and could open upstream's data folder. One literal rule each closes that, at no cost per sync.

**Rejected.** Renaming everything; naming our packages after the brand.

**Changes our mind.** A legal request about internal identifiers.

## D17. Prune and relocate

**Decision.** Remove `.repos/`, the marketing and docs apps, `infra/`, upstream's `.github`, and upstream's trademark and contributing files. Move upstream's agent-instruction files to `docs/upstream/`. Own the root instruction files and `t3.json`.

**Evidence.** Source: `.repos/` is about 29,500 of about 41,200 tracked files and no product code was found importing it; the marketing and docs apps carry upstream's brand material, which a public repo would republish; upstream's workflows mostly need paid runners and six use elevated triggers; root instruction files load automatically into agent sessions working in the checkout, and `t3.json` can run a script when a worktree is created.

**Assumed.** The workspace builds without the pruned folders. WP-03 proves it or substitutes empty stub packages.

**Rejected.** Keeping everything and excluding it from builds only.

**Changes our mind.** A pruned folder turns out to be needed at run time.

## D18. Our own database file and HTTP prefix

**Decision.** Our state lives in a separate SQLite file, used only for data that must persist across clients (account labels, device registrations). Our endpoints sit under our own prefix behind the existing session check, each declared with the role it needs.

**Evidence.** Measured: upstream's numbered migrations went from 072 to 179 in eight weeks; its RPC contract files had 35 and 92 commits in 30 days.

**Rejected.** Adding migrations or RPC methods to upstream's files.

**Changes our mind.** A feature needs a transaction across both databases.

## D19. The inbox is a selector, plus three typed feeds

**Decision (revised after audit and redesign).** Each thread's state (needs you, failed, working, waiting, done), its current action in plain words, its subagent strip and every count are computed by one selector in `fork-inbox` from thread state the clients already hold. Phone, Mac, widget, Live Activity and notifications all read it, so two screens cannot disagree: a dependency test fails when a surface works out status for itself, and a consistency test renders one fixture through every surface and compares. Failed checks, completed reviews and limit thresholds are not thread state: each arrives through a typed feed defined in the same package, so the packages that produce them plug into a contract that exists first.

**Evidence.** Source: thread summaries already carry pending-approval, pending-input, proposed-plan, subagent-request, active-run, background-task and running-subagent fields on both clients. Audit: thread flags alone do not specify checks, reviews or limits.

**Rejected.** A server-side inbox table with its own subscriptions and polling. A four-column board in v1.

**Changes our mind.** The inbox needs items no client holds, such as checks on pull requests with no thread.

## D20. Radar moves ideas only

**Decision.** A collector in CI reads public feeds into one bounded data file. One model call with tools disabled, on the owner's Mac, triages it. The digest proposes at most five items and marks sources that stopped answering. The owner decides adoption. Nothing is implemented automatically. We claim a digest, not complete coverage.

**Evidence.** Feeds for the watched tools were fetched and work; several ship daily, so a weekly digest is the right grain. Changelog text is untrusted input. A model key must not live in a public repo.

**Rejected.** Auto-opening implementation branches. Diffing closed products' binaries in public CI.

**Changes our mind.** The digest is ignored four weeks in a row: make it monthly or drop it.

## D21. Capability tracker

**Decision.** One list of the CLI capability names we use, each with a fingerprint of the fields we read. Collectors compare names per CLI release. Unknown events render as a generic row on both clients. The public claim is limited to that: it tracks what we use and lists what is new; it does not detect every change.

**Evidence.** Source: one CLI exposes about 200 client methods, 86 of them experimental; upstream's server references about 40. The other CLI's SDK is proprietary, so only names and hashes may be committed. Upstream pins SDK versions that lag the CLIs by weeks.

**Rejected.** Tracking by version number. Committing vendor type files.

**Changes our mind.** A vendor publishes a stable, licensed capability manifest.

## D22. Free standard runners, our workflows only

**Decision.** Eleven small `fork-*` workflows on standard hosted runners, each with the smallest token it needs. One trusted publisher job is the only one that may push a candidate; it runs code from `main` only. iOS is an unsigned archive until M6. The same script runs on the owner's Mac if the runner is too small. A free hosted iOS build is unproven until one run is green.

**Evidence.** Source: 20 of upstream's 30 workflows name a paid runner service; some would wait until cancelled; several act on contributors or deploy. Published runner sizes (assumed until WP-06 and WP-13 confirm): macOS standard runners have 14 GB of disk.

**Rejected.** Keeping upstream's workflows behind repository-name guards: a global rename of the slug would switch them on.

**Changes our mind.** The iOS archive cannot fit; then it builds on the owner's Mac and CI checks its summary.

## D23. Translations are best effort

**Decision.** English is the tested language. Other catalogs are re-keyed when possible and fall back to English otherwise.

**Evidence.** Measured: catalog keys are hashes of the English text, so a rename changes every key; the re-keying code matched 485 of 485 on `main` but mostly failed on three older releases that used a different library version.

**Rejected.** Blocking syncs on full translation parity; calling a translation service.

**Changes our mind.** The owner wants another language tested.

## D24. Public after M1

**Decision (default).** The repo becomes public once every M1 package is accepted and the publish check (D30) passes on every ref. Controls: generic patterns in CI, a private deny-list outside the repo, no-reply commit identities, documentation host names in fixtures.

**Evidence.** Free macOS CI matters from M2. Until then Linux minutes are enough.

**Rejected.** Public from the first commit (nothing useful to show, more to scan). Private until the end (no free iOS CI).

**Changes our mind.** The owner prefers either extreme; nothing depends on it except CI minutes.

## D25. Apple last

**Decision.** Everything through M4 builds and tests with the simulator and an unsigned archive. Membership, keys and the app record are created in M5, the last milestone of phase 1, after the release rehearsal has run without credentials. The flagships come after it (D34), so "last" now means last before the app is on the phone, not last of everything.

**Evidence.** Owner's instruction. Source: an archive can be built with an ad-hoc identity and signed at export.

**Cost.** Push, the widget's app group and real network switching are verified on a device only at M5. The budgets in PLAN section 8.4 stay targets until then.

**Changes our mind.** The owner chooses an early cable install with a free personal team (owner decision O8).

## D26. Licences

**Decision.** MIT and Apache-2.0 code may be copied with notices kept and changed files marked. Closed, GPL, AGPL and source-available code informs behaviour only. Upstream's `LICENSE` and third-party notices are never edited. The product has its own name and artwork and says it is unofficial.

**Evidence.** Upstream's licence and trademark files. This is an engineering reading, not legal advice.

**Changes our mind.** Legal advice.

## D27. The egress capture is the privacy test

**Decision.** A release is private when a capture of every connection attempt and DNS lookup, from a fresh profile, idle and in use, shows nothing outside a short allowlist.

**Evidence.** The identifier gate reads text; it cannot see a URL assembled at run time, traffic from a dependency, or a child process. Source: CI detection switches upstream's analytics off by itself, so a naive CI run would pass for the wrong reason; the harness must clear those variables and include a planted request that it must catch.

**Rejected.** Trusting the gate and unit tests alone.

**Limits.** The harness covers the server and web client on Linux: 15 minutes idle, then scripted use, with a triggered fixture to prove it sees traffic that appears only after an action. The packaged Mac app is captured before M1 closes and the phone before M6 closes; neither milestone closes without it. A lookup of a reserved `.invalid` name counts as an attempt.

## D28. Phone: our own shell and core screens inside `apps/mobile`

**Decision.** The phone app is ours from the root down to the screens used every day: tabs, Home, the thread frame with its four parts, the sheets, the message box, Agents, Projects, Accounts and Start Something. They live in `apps/mobile/src/fork/`. Upstream's conversation feed, diff viewer, terminal, file viewer, markdown and dictation stay, each mounted as an engine behind one adapter file. Upstream's logic (commands, queue, fork, add-project, subagent bucketing) is reused; only the presentation is rebuilt. One captured seam in the navigator swaps the root screens and keeps upstream's route names. The design is DESIGN.md.

**Evidence.** Source, at both pins: one static native-stack config with about 100 route screens, 12 local native modules, patched vendored dependencies, no bottom-tabs package, no biometric module. Measured on upstream's history over 30 days: about 1,020 commits in the phone app, 750 of them in its feature folders (390 in threads, 68 in home) and 17 in the navigator file; about 1,050 in the shared client runtime (about 176,000 lines) and 400 in contracts. The feature folders hold about 172,000 lines.

|                          | (a) Own screens inside `apps/mobile` (chosen)                                           | (b) Own app folder on upstream's runtime and native modules                                                          | (c) Native SwiftUI on a small protocol client                                     |
| ------------------------ | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Feel                     | Good, with React Native's ceiling on lists and sheets                                   | The same ceiling                                                                                                     | Best                                                                              |
| Effort to v1             | Smallest: build setup, native modules, connection and engines are reused                | Large: a second Expo project whose build config, module linking and vendored patches must be copied and kept in step | Largest: protocol client, cache, feed, diff, terminal and dictation written again |
| Upstream churn we absorb | High in the engines we mount, low in our screens; one seam file with 17 commits a month | Runtime and contract churn still lands; engines must be imported across apps or copied                               | Every protocol change, by hand, with no tests from upstream                       |
| Survives regeneration    | Yes: an owned folder, one patch, rules                                                  | Yes, but its app config drifts from upstream's                                                                       | Yes, and it never receives upstream's phone work                                  |

**What we lose or delay.** Anything new upstream adds to its home, thread list, approvals or composer no longer reaches the owner by itself: it lands in screens we do not show, and becomes a radar item to rebuild or skip. Upstream's own list settings (grouping, swipe actions, pin order) go. Android and the iPad split layout are untested and not promised. Our screens are English first. Kept upstream screens (settings, terminal, files) are re-coloured, not redesigned. The feel has React Native's ceiling. An engine can break in any sync (R14).

**Rejected.** (b) duplicates the most fragile part, the native build, to avoid one seam. (c) is the second client the plan excludes; it returns with the Nitro trigger. A reskin of upstream's screens: the owner's requirements need a different structure, and a reskin would be replaced later.

**Changes our mind.** The seam or an engine breaks in more than one sync in four. Upstream retires the Expo app (PLAN 8.1). The WP-17 spike and its fallback both fail to mount the feed in our frame. Device measurements in WP-35 show lists or sheets cannot meet the budgets.

## D29. One remote-media policy: nothing outside loads until tapped

**Postponed (2026-12-23).** Pictures in a message load as they do upstream. Icons of links come from the linked site and no longer through Google. Tapping to load can return as a setting.

**Decision.** On web and phone, an image, video, link preview or site icon whose address is outside the Mac is not requested until the person taps it. The rule is applied where the request is made, not in a settings screen. Remembering an origin is later.

**Evidence.** Audit: these loaders are outbound traffic that a server-side capture never sees, and a message can make a client contact any host, revealing address and time.

**Rejected.** Fetching media through the Mac: it moves the request and adds a fetcher for untrusted addresses. Blocking with no way to load.

**Changes our mind.** Daily use shows the tap is a real cost for origins the owner trusts: then per-origin memory moves forward.

## D30. The public history starts clean; every push passes a publish check

**Decision.** The public repository begins at a commit made for publication. Base commits are built from pruned, rebranded trees by a fixed bot identity; replacement artwork comes from rule files, so no base tree and no object holds upstream's marks. `./fk publish-check` scans every ref, object, author, committer, tag and message before a push, and the artwork hashes in `fork/gates/` fail it. Earlier private history and hosted logs stay private or are deleted (O17).

**Evidence.** Audit: version 1's overlay layer left upstream's marks in base trees that would have been pushed, and personal committer data and old tags travel with any push.

**Rejected.** Rewriting an existing history at publication time. Keeping an overlay layer.

**Changes our mind.** Nothing foreseeable. Publication cannot be undone, which is why the check runs on every push and not once.

## D31. Account autopilot: one scheduler, fixed rules, moves between turns, on by default

**Decision.** One scheduler on the Mac serialises choose, hold and start for every way a run can begin (a message, the queue, a schedule, a delegated task, a crew step); a path it cannot cover is marked unmanaged. For each start it picks, among the accounts allowed for the project with room in both the short and the weekly window above a reserve (default 10 points) and the outstanding holds (a flat 5 points per start), the one whose weekly window refills soonest, then the one with most left, preferring an account that has the tools the thread has used. If nothing has room the thread waits: an account is free again at the latest refill of the windows blocking it, and the earliest such account is taken. A stale or missing reading is unknown: refresh once, then fall back to the owner's order. A thread moves only between turns. After every settled turn the app keeps a small local record (goal, pins, worktree, last checks, next step), so a move needs no summary at the moment of the limit; a model-written summary is an extra when there is room. Every move is listed and can be undone from the next turn. Switching is automatic and on by default, between vendors and between the owner's own accounts of one vendor. Moving between two Codex accounts is not built (the owner has one).

**Evidence.** Source, at both pins: upstream already has limit recovery (wait and resume after a reset), a provider-switch service, a transcript handoff and a single fallback for a new thread; what it lacks is choosing among accounts, holding room for concurrent starts and timing the move. The challenge showed the first version's arithmetic was wrong in two places (an account is free at the latest, not the earliest, of its blocking refills; concurrent starts could all take the same room) and that a summary prepared "before the limit" cannot be relied on when a limit arrives unannounced. Owner's ruling: this is a personal tool, so there is no opt-in, warning or consent step.

**Rejected.** Moving mid-turn. Summarising after the limit. Reading tokens or credentials to learn limits (D15 still holds). A percentile forecast of what a start will use (a flat hold until real data shows it is wrong). Pinning a thread to one account for life. Hiding limits.

**Changes our mind.** The head-to-head shows no more jobs finished than upstream's wait-and-resume. Handoffs lose enough context that threads go wrong after a move: then moves become "ask". Real use shows the flat hold is too small or too large.

## D32. A flagship reuses upstream, says what is new, and must beat upstream on one number

**Decision.** Each flagship package names the upstream services it calls and the part that is new. It lists how it can fail, with a test for each way. It has one head-to-head scenario run on unmodified upstream at `v0.1.17`, on upstream's current `main` and on our build, with one number and the direction it must move. Ours must beat the better of the two; a tie loses the flagship label; a faster result never excuses a new safety failure, and raw counts are published. If the number does not improve after one fix, the flagship is cut and the cut is recorded here. Nothing upstream already does is described as new.

**Evidence.** Owner's bar: clearly better than upstream, not another fork. Source: the services listed in PLAN section 9.4 exist at both pins.

**Limits.** A replayed provider can prove mechanics (turns finished, facts present, steps taken), not the quality of a model's work. Scenarios that need real models say so, use the owner's accounts with permission (O15), and report a median of three runs.

**Rejected.** Feature lists without a measurement. Comparing against the stable pin alone (revised: upstream's `main` may already have the feature, so the stronger of the two is the bar, and the comparison is rerun at each sync).

**Changes our mind.** Upstream ships the same thing: the flagship becomes "already present" and our code is removed in that sync.

## D33. A crew's audit is done by another vendor's model, on a frozen diff, without the builder's chat

**Decision.** Crews are presets (plan, build, audit) with a model per step, on the same engine as Review; there is no free-form role editor. The audit step runs on a model made by a different vendor than the build step's model: what counts is who made the model, not which CLI or account reached it, and the model that actually ran is checked. The auditor receives the task, the frozen diff with its digest and the test results, and nothing from the builder's chat. Its answer is typed: pass, changes requested, or not enough evidence, with findings. The verdict lapses when the diff changes. Rounds are bounded (default two), then the owner is asked. If a fallback would make the auditor the builder's vendor, the crew stops and asks. The owner may turn the rule off per crew, and such a crew is labelled wherever it appears. A pass never merges anything.

**Evidence.** This plan was audited that way and the audit found eight blockers its author had missed. Source: upstream can delegate a task to any provider, starting from only the supplied task, and run workflows; the independence rule, the frozen input, the lapsing verdict and the bound are new.

**Rejected.** The builder reviewing itself. Passing the builder's notes to the auditor "for context". Unbounded fix loops. Independence by CLI or by account. A role editor.

**Changes our mind.** The head-to-head shows no fewer owner actions than upstream's workflows. A run with real accounts shows no more seeded defects caught than a single agent.

## D34. Phase 1 ends on the owner's iPhone; flagships follow in a fixed order

**Decision.** Phase 1 is the privacy base, sync, the rebrand and the phone core, and it ends with TestFlight and push on the real phone. Then, in order: account autopilot, ship loop, crews, visible context, toolbox. Radar and the trust layer run beside them.

**Two adjustments to the order as given, each for a stated reason.** (1) Projects, the read-only Accounts table and the widget stay in phase 1, although the short list for phase 1 named only Home, thread, agents, answering and starting: account limits on Mac, phone and widget and the owner's Projects requirement were set earlier as part of the first release. The GitHub tab and the Checks part of a thread wait for the ship loop; the shell takes tabs and thread parts from a registry, so phase 1 ships three tabs with no empty one. (2) The Apple steps move from the very end to the end of phase 1 (D25); otherwise nothing would reach the phone until every flagship was finished.

**One suggestion not applied.** Pinned facts (from visible context) make autopilot's handoffs safer. The order was kept; the handoff carries pins as soon as they exist, and visible context's tests check a move.

**Changes our mind.** The owner prefers three tabs to wait for four, or wants any flagship before the phone release.

## D35. Rulings on the independent challenge of the flagships

The flagship designs were challenged by an independent auditor before any was built. The owner and the coordinator ruled on each point; the rulings are settled and the packages follow them.

| Taken                                                                                                                                                                                                                                   | Where             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| "Next decision": Needs you ordered by what expires first, then by how much stopped work an answer frees, then age; duplicate parent and child waits are one card; receipts survive a disconnect; no number when the chain is incomplete | WP-37, 24, 40, 20 |
| Autopilot's arithmetic: one scheduler with holds; a route is free at the latest of its blocking refills; a stale reading is unknown                                                                                                     | D31; WP-48, 49    |
| A small local record after every settled turn, instead of relying on a summary written before the limit                                                                                                                                 | WP-49             |
| Three receipts that are never mixed: compaction, handoff, file checkpoint; "kept" and "left out" only for what we sent                                                                                                                  | WP-55             |
| Independence by the vendor of the underlying model, on a frozen diff; the verdict lapses when the diff changes                                                                                                                          | D33; WP-53        |
| Checks evidence tied to the exact commit; merge passes the expected head                                                                                                                                                                | WP-51, 52         |
| Replace the Antigravity usage reader that copies the login file                                                                                                                                                                         | WP-10             |
| The challenge's win conditions become the head-to-head tests, one number each; the stronger of `v0.1.17` and `main` is the bar                                                                                                          | D32; WP-47        |

| Changed by the owner                                              | To                                                                                                                                                                                     |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same-vendor switching behind an opt-in and a sentence about terms | Automatic and on by default; one README line that it is the owner's choice; no warning in the app                                                                                      |
| Switching between two Codex accounts "asks"                       | Not built                                                                                                                                                                              |
| A free-form crew editor                                           | Presets with a model per step, same engine as Review                                                                                                                                   |
| Fixes for failed checks need standing permission                  | They run by themselves, at most twice, on branches this app's threads own, in the thread's sandbox, from a trimmed and redacted excerpt marked untrusted; other branches show Fix This |
| A forecast of what each start will use                            | A 10-point reserve and a flat 5-point hold                                                                                                                                             |
| A toolbox that installs and pins versions                         | It shows and switches what the CLIs already load; no installer                                                                                                                         |

**Rejected, with the reason.** Handing Claude continuation to the CLI only (loses the move list and Undo). Pinning a thread to one route (defeats the purpose). Consent that expires after 24 hours (personal tool). One owner-selected batch of fixes (the bound and the sandbox already limit it). Sending no transcript by default in a handoff (upstream's handoff is used as it is). Hiding limits.

**Removed as a consequence.** Every step that existed only for vendor permission: opt-in sentences, two owner choices (formerly O25 and O26), the terms-page watch in the radar, and the terms risk. Kept: no secrets or personal data in the public repository, no phone-home, approvals bound to the exact action, licence rules for copied code.

## D36. ARCHITECTURE.md binds all owned code; how the seams meet it; what a hook costs

**Decision.** [ARCHITECTURE.md](ARCHITECTURE.md), owned by the design lead, binds every file we own and is not copied into the plan. The gate enforces its sections 1, 3 and 4 (WP-01a); the feature manifest, registry and "remove one line and it still builds" test are WP-09 and WP-17; the phone and Mac rules are WP-18 to WP-21 and WP-08; day-one tools are WP-61; the update budgets are measured by WP-02, WP-03 and every sync.

**Four readings, where the rules met the seams already designed.** None of the rules had to be refused.

1. _Only adapters import upstream._ The shared selector (`packages/fork-inbox`) therefore takes our own contract types, and one adapter per client maps upstream's thread shell into them. Each upstream service a flagship reuses (provider switch, handoff, recovery, compaction, workflows, checkpoints, pull-request watch) sits behind a port with one adapter file. The sync harness that drives upstream's connection supervisor lives in an adapter folder.
2. _Removing one feature must not break another._ Some features build on others (autopilot on limits, crews on review, the GitHub tab on checks). Read as: the selector, tokens and kit, roles, the Face ID gate and transport are platform, not features; a feature reaches another only through a port that answers "not installed", so the dependent still builds and its core tests pass.
3. _The Mac holds an update that would strand an old phone._ Read as a check in the sync gate: every candidate runs the fault replay test against the last two phone builds; a change of the exact-match protocol number holds the candidate until a phone build that speaks both numbers is installed (D37); a refused phone is told "Update your phone first". Before the first TestFlight build, "the last two phone builds" are the phone code of the last two accepted `main` commits.
4. _Replay the real hooks across three stable releases in M0._ In M0 only rules and the first few hooks exist. WP-02 and WP-03 replay what exists, and the replay is rerun when the real seams land (WP-09, WP-17) and on every sync.

**Evidence: what a hook costs.** A one-line insertion was replayed at up to 60 random positions in eleven likely seam files across nine consecutive stable releases (`v0.1.8` to `v0.1.17`) with a three-way merge. It conflicted in 1% to 9% of releases depending on the file (worst `apps/server/src/ws.ts` at 8.9% and `ProviderTurnStartService.ts` at 7.2%; best the phone's `app.config.ts` at 1.1% and `Stack.tsx` at 2.2%). An import line conflicted 4 times in 74 changed merges. No seam file was removed or renamed; one (`usageLimitRecovery.ts`) has existed only since `v0.1.16`. With twenty hooks that is about one conflict per release, each a one-line fix. It measures text only, so every hook keeps a test at its caller.

**Consequences.** `ws.ts` is not used as a seam where another exists (no package uses it). Each hook is one import and one call. Autopilot's admission is one call where a run is created; `ProviderTurnStartService.ts` only checks the reservation (D38).

**Changes our mind.** The replay of the real hooks goes over the budgets on two syncs: the seam is redesigned before any new feature.

## D37. Rulings on the foundation audit

**Decision.** The audit of M0, WP-08, WP-09 and the architecture rules said NO-GO with ten blockers. All ten were accepted and are written into the packages. What changed:

1. **Hand-off.** Tooling and rules merge to `main` package by package. The generated tree stays on `candidate/<tag>` until M0 has a GO, then is promoted once.
2. **Base identity** covers the pin, `fork/tool/transform/`, `fork/rules/`, `fork/identity.json` and the formatter in `fork/toolchain/`. Changing a gate or CI does not change a base.
3. **Pruning** first removes the live links to what is deleted (`vite.config.ts`, `check-changed`, the workspace list).
4. **The formatter is a pinned outside program** with static settings, version `oxfmt` 0.81.0, the one upstream's toolchain resolves at the pin. Upstream's own configuration is code, so the transform does not load it.
5. **Artwork** is matched by content hash everywhere in the raw tree, not by a list of folders.
6. **The gate has exact allowed contexts**; no whole folder is exempt.
7. **A review covers the full candidate tree** and the `main` commit it was checked against, and is stored outside the candidate.
8. **The app backs up both stores itself** before a first migration, on every start path.
9. **A composition root per app** is the only place that binds features; the manifest is data.
10. **A new protocol number waits for a phone build that speaks both.**

**Cut to keep M0 small:** the separate `doctor` command, hook installation and the worktree mode of `verify`; the authorship check on patches.

**Function length and formatting use pinned `oxlint` and `oxfmt`** rather than a parser of our own.

## D38. Rulings on the app and flagship audit

**Decision.** The audit of M1 to M11 said NO-GO on every milestone, with 22 blockers. Each was checked against the source at the pin; all 22 are real defects and are written into the packages, mapped in the last table of WORK-PACKAGES.md. What changed:

1. **Day-one tools** are proved by a witness from the running session, not by reading files (WP-61).
2. **Pairing** checks the phone's signer before the code is sent. The Mac spends the code before it answers, so a wrong reply leaves no session and needs a new code (WP-15).
3. **Operator** can type in a terminal; the list of privileged sends is generated from every write, of any scope (WP-14, WP-16).
4. **Needs you** loads every open request, not the one summary a thread carries. The selector now comes before the shell and pairing screens (WP-37, 17, 15).
5. **The pod lock** is ours, because upstream commits none (WP-13).
6. **Receipts come from the Mac** and are tied to delivery; "Not sent" means nothing left the phone (WP-20).
7. **Gaps** are found by a log identity and a digest per view, never by sequence numbers (WP-64, new).
8. **The fault replay** drives the real stores and must show one effect per accepted action; old phones are tested through real decoders (WP-18, 64, 08).
9. **Terminal sessions** are counted per project with upstream's import; a provider's own child agents are read-only (WP-44, 42).
10. **Sends are bound to what was on screen** and refused by the Mac otherwise (WP-65, new).
11. **A thread started from another** gets its own copy of the files and its account in the first message (WP-43).
12. **Release:** inputs are final before the rehearsal; O19 before signing and O22 before upload; eight device lines must pass; names on a locked phone use a lookup-only key (WP-34a, 34b, 35, 33).
13. **Head-to-head** runs on three commits and needs a strict win over the better baseline (WP-47).
14. **Limits** are windows as each provider reports them, each with its own observed time (WP-10, 48).
15. **Admission** happens where a run is created, not at turn start, which is too late (WP-62, new; replaces the single hook in D36).
16. **One wake sweep** resumes parked starts; the record is seeded before the first launch (WP-49).
17. **Check actions** go through a forge adapter with fixed ids; queued is not merged (WP-25a, 51).
18. **The fix bound is durable** and an unknown failure asks; preflight and readiness are their own package (WP-52; WP-63, new).
19. **An audit** is a fresh session; an unreported model gives no pass; findings have one path to the builder (WP-53, 26a).
20. **Compaction** is marked on every path, with a receipt only when it was seen to apply (WP-55).
21. **Tools** are checked at every run start, and a switch never overwrites someone else's edit (WP-57).
22. **Capability checks** compare field shapes; restores and sandbox are scored on fixed cases (WP-29, 59, 60).

**Taken in a smaller form.** A list of every terminal session: a count and upstream's import. Always a separate workspace: the default, with "same folder" kept as a labelled choice from the latest state. A replay-watermark protocol: the digests cover it. A sandbox before any automatic fix: the turn runs without merge, publish and raw-log tools, and where that cannot be shown the owner taps Fix This. Wider test matrices: one table-driven test each.

**Declined.** Proof of the phone's key on the Mac before the code is spent: the code is shown to one phone, and the cost of a wrong reply is making a new code. Holding a run until a changed tool is reviewed: the notice comes before the run, and most changes are the owner's own. Never showing the question on a locked phone: the design keeps it, as plain text, and it can be turned off.

**Moved, nothing dropped.** Create Pull Request on the phone arrives with the forge controls in M7. The Mac spec (WP-22) moves to M6. WP-23 and WP-27 become tier 3 because they send approvals.

## Corrections to the research

Checked in upstream's source while writing this plan.

| Research statement                                                                                     | What the source shows                                                                                                                                 | Effect on the plan                                                                                   |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The sync experiment's notes say telemetry tiers replaced the on/off flag at `v0.1.12`                  | The tiers landed on 2026-12-22, after `v0.1.17`. That tag still computes a boolean default in the analytics service. The privacy audit had this right | The first sync needs a telemetry rule for the older shape. Rules get an `anyOf` form (WP-01a, WP-02) |
| The prototype rules "fit main"                                                                         | Confirmed, and it matters: they do not fit the latest stable tag                                                                                      | WP-02 re-derives rule hit counts for the pinned tag                                                  |
| Removing reset credits loses the "Use reset" feature                                                   | On macOS the reader returns before touching any file, and upstream documents that Claude resets are unavailable for keychain logins                   | Nothing is lost on the owner's Mac; "Use reset" through the CLI is new work behind a spike           |
| Fix the network switch by editing the supervisor's replacement logic                                   | The wakeup stream is injected by the app, so the race can probably be armed from our code                                                             | D13; no supervisor patch unless the spike fails                                                      |
| "CI enforces it by regenerating the tree"                                                              | The prototype has no base commit, capture or verify step                                                                                              | WP-01b builds them; PLAN section 6.2 says what exists                                                |
| Markdown files and the marketing and docs apps are left out of the rename because they are not shipped | True for a binary, not for a public repository, which would republish them                                                                            | D17: prune those apps; extend names to `docs/`                                                       |
| Runner image names and sizes for iOS builds                                                            | Not checkable from source                                                                                                                             | Marked as assumptions; WP-06 and WP-13 confirm                                                       |

**Corrections from the plan audit** (accepted; each is closed by a package in the last table of WORK-PACKAGES.md):

| Version 1 said                            | The audit showed                                                                    | Now                                                                         |
| ----------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| "568 conflicts against 0"                 | Different denominators; zero means Git merge conflicts only, and rules still broke  | Both figures with what they count (D3)                                      |
| A moving `base` branch                    | The base could not be recovered or authenticated later                              | Pure base commits under immutable tags (D5)                                 |
| An overlay layer for our artwork          | Upstream's marks stayed in base trees bound for a public push                       | Replacement rules; publish check (D4, D30)                                  |
| Replace the reset-credit file with a stub | Identity helpers in that file would break account limits                            | Split the file; remove only the token-reading calls (D15)                   |
| One network choke point                   | HTTP routes, pull-request writes, workflow stops and the outbox bypass it           | One gate at final transmission, with a table of every privileged send (D10) |
| Pair, then use any learned route          | Credentials were reused across learned routes, with a bearer fallback               | One HTTPS origin, key-bound only, fail closed (D9, D10)                     |
| Retry the command after reconnect         | The client resolves "the current run" when it sends, so a retry can hit another run | Frozen target and receipt lookup (D12)                                      |
| Telemetry off by a default                | Exporters also read environment and bootstrap input                                 | Three locks, tested at the sink (D14)                                       |
| One model for push                        | Alerts and Live Activity updates use different tokens, headers and payloads         | Two envelopes (D11)                                                         |

Not re-checked: figures from the merge and transform replay, the survey of other projects' licences and encryption, and the survey of vendor terms (no longer used by any package). They are used as reported.

## Open spikes

| Spike                                                                                                                                   | In             | Decides                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------- |
| Does "copy link" still work with our URL scheme                                                                                         | WP-04a         | Keep or hide the action                                 |
| Canary data-folder trace under a sandbox profile                                                                                        | WP-05          | How promise P6 is tested                                |
| Network-namespace capture on a hosted Linux runner                                                                                      | WP-07          | How promise P1 is tested                                |
| Screenshot route for phone and web                                                                                                      | WP-36          | How every screen package is checked                     |
| "Use reset" through the official CLI                                                                                                    | WP-10          | Button behaviour (D15)                                  |
| Debug client with arbitrary loads off                                                                                                   | WP-12          | Transport-security settings per build type              |
| Smallest scope set for a view-only phone                                                                                                | WP-14          | D10                                                     |
| System tab bar from the current navigator; feed without upstream's header and composer                                                  | WP-17          | Shell route; D28                                        |
| Current action from the thread shell alone; what marks a limit pause                                                                    | WP-37          | Whether WP-45 adds a field                              |
| What a pending request carries (question, effect, suggestion)                                                                           | WP-40          | Sheet content                                           |
| Resume-probe wakeup on path change                                                                                                      | WP-19          | D13                                                     |
| Does stopping a run leave its subagents running, per provider                                                                           | WP-41          | Whether "Stop this agent" is offered                    |
| Steps and files for a subagent with no thread of its own; retry through the main agent; stop where the provider reports it cannot close | WP-42          | What one subagent's page shows                          |
| Cancel one background task, per provider                                                                                                | WP-45          | Stop for things running on the Mac                      |
| What the server returns per project without opening a thread                                                                            | WP-44          | Project page content                                    |
| Which witness each CLI gives that a skill, plugin, MCP server or hook loaded, without a model call                                      | WP-61          | What the parity test and the toolbox can claim per kind |
| The fewest captured calls that cover every place a run is created                                                                       | WP-62          | Which start paths are managed                           |
| Check and dispatch as one step in upstream's command policy                                                                             | WP-65          | Whether bound sends need a captured call                |
| Withholding merge, publish and raw-log tools for one turn                                                                               | WP-52          | Whether a fix may start by itself                       |
| Antigravity usage through the CLI's own output, with the account bound without touching credentials                                     | WP-10          | Whether that account can take part in automatic choice  |
| Can the replay provider script a limit, a compaction and a subagent at the stable pin                                                   | WP-47          | Which head-to-heads need real accounts                  |
| Can a crew be an upstream workflow plus our rules                                                                                       | WP-53          | Runner design                                           |
| What each provider reports about context, and whether it compacts by itself                                                             | WP-55          | What the Context screen can show                        |
| Each CLI's own on/off setting for a skill, plugin, MCP server or hook                                                                   | WP-57          | Where the toolbox offers a switch                       |
| Forge job to local command                                                                                                              | WP-52          | Preflight                                               |
| Each CLI's sandbox options                                                                                                              | WP-60          | What "sandboxed" can mean                               |
| Which starting points of a fork can be given their own copy of the files                                                                | WP-43          | Choices in "From a thread"                              |
| Read and write scopes in the source-control layer                                                                                       | WP-25a         | Who may re-run                                          |
| Output shape of each CLI's own review command                                                                                           | WP-26a         | Findings adapter                                        |
| Keychain access from the server process                                                                                                 | WP-32b         | Vault adapter                                           |
| Name lookup with the lookup-only key from a notification extension while locked                                                         | WP-33, WP-35   | Names on the Lock Screen (O7)                           |
| Expo export with an ad-hoc identity; export with cloud-managed signing                                                                  | WP-34a, WP-34b | Signing route                                           |

## Spike results

None yet. One entry per spike when it runs: what was run, the result, and the decision or package it changes.
