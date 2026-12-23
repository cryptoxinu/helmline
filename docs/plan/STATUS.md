# Helmline build status

**Start here.** This page is the whole state of the build: how to run it, where it stands, and what closes each phase. A session with no chat history can begin from it. What each package is: [WORK-PACKAGES.md](WORK-PACKAGES.md). The product and its promises: [PLAN.md](PLAN.md). Why: [DECISIONS.md](DECISIONS.md). The iPhone design: [DESIGN.md](DESIGN.md). The rules all our code must follow: [ARCHITECTURE.md](ARCHITECTURE.md).

M0 is closed: the renamed tree builds and passes the tests that upstream passes. **Phase 1** is M0 to M5 and ends with the app on the owner's iPhone. **Phase 2** is the flagships, M6 to M11.

## The leaner scope

Two things changed on 23 December 2026, and this section goes before anything older in these documents.

**The owner's ruling.** This is a personal, non-commercial tool. Build what is used every day, keep it tidy and easy to update, and leave out ceremony. Switching between accounts is automatic and on.

**What upstream already does.** Reading the source at the pin showed that much of what we planned to build is there and good: approval and question cards, the queue and steering, a page for skills, plugins and MCP servers, pull requests and checks that wake an agent, delegation to another company's model, workflows, review guides, starting threads and adding projects from the phone, and pairing over Tailscale. We keep those, switch on the ones that were off or hidden, and build only what is missing:

| Ours                                                                       | Where                                                       |
| -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Threads sorted by what they need, with subagents as a strip                | `apps/mobile/src/fork/home`                                 |
| What is left on every account, on the phone and in the Mac's sidebar       | `apps/mobile/src/fork/accounts`, `apps/web/src/fork/limits` |
| Carrying on with another account at a limit                                | `apps/server/src/fork/autopilot`                            |
| Telling the phone, straight from the Mac through Apple                     | `apps/server/src/fork/push`                                 |
| The work on the Lock Screen and in the Home Screen widget                  | `packages/fork-core/src/card.ts`, `apps/mobile/src/fork`    |
| Signing and TestFlight from the Mac, so that no key leaves it              | `fork/tool/testflight`                                      |
| Plan, build, and an audit by another company's model, as one word: crew    | `fork/rules/crew.mjs`                                       |
| Usage and context beside every thread, workflows and review guides on      | `fork/rules/defaults.mjs`                                   |
| Black and white instead of blue; colour only says something about the work | `fork/rules/accent.mjs`                                     |
| A weekly list of what other tools released                                 | `fork/tool/radar.mjs`                                       |

In the table below, `upstream` means that upstream's version is kept and nothing of ours is needed, `lean` that the part worth having is built, and `dropped` that it is not worth its upkeep. A dropped or upstream row can come back when daily use shows a real gap.

## 1. How to run the plan

**Who does what.** Opus 5.6 executes packages and keeps this page. Astra 6.3 audits and never writes the code it audits. Fable 5.2 owns the plan and settles disagreements; the design lead owns DESIGN.md and ARCHITECTURE.md, which the executor does not edit. Sonnet or Haiku may do searches and mechanical edits inside a package. No session audits its own work.

1. **Read** this page, then the Conventions and the nine rules at the top of WORK-PACKAGES.md, then the one package you pick, the PLAN sections it cites, ARCHITECTURE.md (one page) and, for a screen, DESIGN.md. That is enough; do not read everything.
2. **Pick** the first row in table order that is `todo`, has every package in its Needs column `done`, and may run beside whatever is `doing` (section 4). If a row waits on the owner, mark it `blocked (O-number)` and take the next. If nothing can start, stop and report which owner items in PLAN section 15 would unblock work.
3. **Claim** it: set the row to `doing (wp-<id>-<slug>)` in a commit on `main` that touches only this file. Only the managing session edits this file; package branches never do.
4. **Run** it in its own branch and worktree. Spikes first: write each result under "Spike results" in DECISIONS.md before building on it. If a spike and its stated fallback both fail, set `blocked (spike)` with one line of evidence; Fable decides the next step.
5. **Done** means all of these, not most:
   - every Check in the package passes, and each was seen to fail first where it is a test;
   - the package's Stop line is observable;
   - from WP-02 on, `./fk verify --staged` and `./fk gate` pass;
   - a screen package has its screenshots reviewed by a session that did not build it, with no "must fix" left;
   - the review for its tier is done (below);
   - the report exists: what changed, what was run with its result, what is unverified.
6. **Review by tier.** T1: look at the result. T2: a code review by a different session, given only the diff and the package text. T3: T2, then an Astra audit from the diff, the tests and the package text, written to `docs/fork/audits/WP-<id>.md` and ending in **GO** or **NO-GO**.
7. **Merge** into local `main` with the report as the commit message, set the row to `done` with the merge commit in Evidence and the audit file in Audit, and remove the worktree. Push only where PLAN section 15 records the owner's permission (O16).
8. **Resume after an interruption.** Trust only this table, the branches and the audit files. For each `doing` row: if its branch has commits, check it out, rerun the package's Checks to see what is left, and continue; if it has none, set the row back to `todo`. A `review` row needs its review, not more code.

States: `todo`, `doing (branch)`, `review`, `blocked (reason)`, `done`, and `lean`, `upstream`, `dropped` as explained above.

**Routine choices are the executor's.** Naming, file layout, which fallback a spike selects, test design and order within the rules here need no one's approval: decide, record it in the report, move on. PLAN section 15 is the complete list of what needs the owner; each item has a default so that other work continues.

## 2. Exit gates

A milestone closes when every one of its rows is `done`, its demonstration has run once on that commit with synthetic projects, its proof commands exit 0, and Astra's audit in `docs/fork/audits/M<n>.md` ends in **GO**. Astra gets the milestone's diff range, the demonstration record, the test output, the package texts and PLAN section 7.2. It does not get the authors' reasoning. Work for a later milestone may start as soon as its Needs are done. M0 to M5 close in order. M6 to M10 close in order after M5; M11 may close at any time after M5.

| Milestone                     | Demonstration             | Proof commands and records                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0                            | PLAN section 3, row M0    | `node --test fork/tool/test/`; on the exact candidate commit: `./fk verify --commit <candidate>`; `./fk gate --commit <candidate>`; `vp i` (frozen); `vp run check`; `./fk compare-baseline`; the base commit id printed on a second clone. After GO that commit is promoted to `main`, then this page is updated                                                                                                                                                                               |
| M1                            | Row M1                    | `./fk egress`; `./fk gate --packaged <output>`; `./fk publish-check --all`; `./fk ci-lint`; `./fk pii --all`; `vp test run packages/fork-core packages/fork-server packages/fork-limits`; the tools parity test (WP-61) for the three CLIs; the registry "remove one line" test; the hook-replay report inside the budgets of ARCHITECTURE section 7; the old-phone check on the fixture candidate; the committed Mac capture summary; one refused and one accepted fixture sync in the runbook |
| M2                            | Row M2                    | `vp test run packages/fork-core packages/fork-inbox packages/tailscale apps/mobile/src/fork apps/server/stories/ForkRoles.story.ts`; `fork/tool/ios-archive.sh`; `./fk inspect-ios <app>`                                                                                                                                                                                                                                                                                                       |
| M3                            | Row M3                    | `vp test run packages/fork-sync apps/server/stories/ForkResend.story.ts`; the fault replay (WP-64) on 1,000 fixed seeds: one effect per accepted action at its exact target, identical end state, no command applied twice; `baseline.json` beside the new numbers                                                                                                                                                                                                                              |
| M4                            | Row M4                    | `vp test run packages/fork-inbox packages/fork-limits packages/fork-server apps/mobile/src/fork`; the WP-37 consistency test on the WP-46 fixture; the WP-46 record with no "must fix"                                                                                                                                                                                                                                                                                                          |
| M5 (ends phase 1)             | Row M5                    | Two audits. **Before any Apple step:** the WP-34a rehearsal record and `./fk ci-lint`, with M0 to M4 closed. **At the end:** `vp test run packages/fork-push`; the WP-35 checklist with every must-pass line passed on the released build and every performance row measured or "not measured"; the phone capture                                                                                                                                                                               |
| M6 to M10 (one flagship each) | Its row in PLAN section 3 | The packages' story tests; **the head-to-head record in `docs/fork/proof/`, scored on the finished screens against the pin and a recorded commit of upstream's `main`, with the number moved the required way**; the WP-37 consistency test and a WP-46 review of the screens that changed; then a TestFlight build the owner approves (O22)                                                                                                                                                    |
| M11                           | Row M11                   | `vp test run packages/fork-capabilities`; `./fk capabilities --check`; `node --test fork/tool/test/radar.test.mjs`; the proof records for the capability list, checkpoints and sandbox                                                                                                                                                                                                                                                                                                          |

A flagship whose number does not improve is not closed by argument: it is fixed, or cut with a line in DECISIONS.md. The comparison runs against upstream at `v0.1.17` and at a recorded commit of its `main`; ours must beat the better one that works, and a tie or a missing baseline loses.

**On NO-GO.** Each finding names the package that owns it. That row returns to `doing`, the fix comes with a test that fails without it, and Astra re-audits those points only. The milestone stays open; unrelated unblocked work continues.

**On a second NO-GO for the same point.** That approach stops; there is no third attempt at it. Fable reads both audits and the code and writes one of three outcomes in DECISIONS.md: a different approach (the package's Steps are rewritten), the feature moves to "Later" (never for a settled decision or one of the owner's iPhone requirements), or the question goes to the owner with a recommendation and a default (PLAN section 15, O24). The same rule applies to a T3 package audit and to a head-to-head number that fails twice.

## 3. Status

Table order is the default order of work. Tier is explained in section 1, step 6.

| Package                                           | Milestone | Needs                                    | Tier | State         | Evidence            | Audit                          |
| ------------------------------------------------- | --------- | ---------------------------------------- | ---- | ------------- | ------------------- | ------------------------------ |
| WP-01a Transform, rules and gate                  | M0        | none                                     | T3   | done          | `9257545`           | [GO](../fork/audits/WP-01a.md) |
| WP-01b Base, capture, verify, promotion           | M0        | 01a                                      | T3   | done          | `9257545`           | [GO](../fork/audits/WP-01b.md) |
| WP-02 First base and first candidate              | M0        | 01b                                      | T3   | done          | `460c2cc`           | [GO](../fork/audits/WP-02.md)  |
| WP-03 Green build on the generated tree           | M0        | 02                                       | T2   | done          | `460c2cc`           | [GO](../fork/audits/M0.md)     |
| WP-04a Privacy sinks                              | M1        | 03                                       | T3   | done          | `203fb1f`           | [fixed](../fork/audits/M1.md)  |
| WP-05 Private Mac build beside upstream           | M1        | 04a                                      | T3   | done          | `203fb1f`           | [RUNNING](../fork/RUNNING.md)  |
| WP-06 CI on free runners                          | M1        | 03                                       | T3   | done          | `fork-check.yml`    |                                |
| WP-07 Egress harness                              | M1        | 02                                       | T3   | done          | `203fb1f`           | [fixed](../fork/audits/M1.md)  |
| WP-08 Sync intake, candidates, upgrade gate       | M1        | 03, 06, 09                               | T3   | done          | `fork-sync.yml`     |                                |
| WP-36 Design slice: tokens, kit, screenshot tests | M1        | 03                                       | T2   | done          | this merge          |                                |
| WP-09 Seams and registries for server and web     | M1        | 04a                                      | T2   | done          | `203fb1f`           | [fixed](../fork/audits/M1.md)  |
| WP-61 Day-one tools parity                        | M1        | 05, 09                                   | T2   | done          | unchanged           |                                |
| WP-10 Account limits on the Mac                   | M1        | 09, 36                                   | T3   | done          | `203fb1f`           | [fixed](../fork/audits/M1.md)  |
| WP-04b Packaged privacy proof                     | M1        | 04a, 05, 07, 10, 61                      | T3   | todo          |                     |                                |
| WP-11 Public-repo readiness                       | M1        | 03, 04b, 06, 08, 10                      | T3   | done          | public since 23 Dec |                                |
| WP-12 Mobile identity and cloud off               | M2        | 04a                                      | T3   | done          | this merge          |                                |
| WP-13 iOS unsigned archive                        | M2        | 06, 12                                   | T2   | done          | this merge          |                                |
| WP-14 Roles and the allowed-effects matrix        | M2        | 09, 12                                   | T3   | upstream      |                     |                                |
| WP-37 Thread status: the one shared selector      | M2        | 09                                       | T2   | done          | this merge          |                                |
| WP-17 Phone shell and engine adapters             | M2        | 12, 36, 37                               | T2   | done          | this merge          |                                |
| WP-15 Pairing over Tailscale HTTPS                | M2        | 12, 14, 17                               | T3   | upstream      |                     |                                |
| WP-16 Face ID gate at final transmission          | M2        | 15                                       | T3   | dropped       |                     |                                |
| WP-24 Home on the phone                           | M2        | 17, 37                                   | T2   | done          | this merge          |                                |
| WP-40 Approval and question sheets                | M2        | 16, 24                                   | T3   | upstream      |                     |                                |
| WP-18 Sync harness and latency log                | M3        | 17                                       | T2   | upstream      |                     |                                |
| WP-19 Path monitor and replacement race           | M3        | 18                                       | T2   | upstream      |                     |                                |
| WP-20 Frozen-target resend                        | M3        | 16, 18, 40                               | T3   | dropped       |                     |                                |
| WP-21 Running-thread cache and quiet gaps         | M3        | 18, 24                                   | T2   | upstream      |                     |                                |
| WP-64 Reconciliation and the full fault replay    | M3        | 19, 20, 21                               | T3   | dropped       |                     |                                |
| WP-45 Server additions for the phone              | M4        | 09, 14, 37                               | T3   | dropped       |                     |                                |
| WP-65 Sends bound to what was on screen           | M4        | 14, 20, 45                               | T3   | dropped       |                     |                                |
| WP-41 Message box: Send Now, Queue, Stop          | M4        | 16, 17, 20, 21, 37, 65                   | T2   | upstream      |                     |                                |
| WP-42 Agents in a thread                          | M4        | 16, 17, 37, 40, 41, 65                   | T2   | upstream      |                     |                                |
| WP-44 Projects on the phone                       | M4        | 17, 20, 37, 45                           | T2   | upstream      |                     |                                |
| WP-28 Accounts on the phone and the widget        | M4        | 10, 17, 37                               | T2   | done          | this merge          |                                |
| WP-43 Start Something                             | M4        | 16, 28, 44                               | T2   | upstream      |                     |                                |
| WP-26c Changes section on the phone               | M4        | 16, 17, 20, 21, 37                       | T2   | upstream      |                     |                                |
| WP-46 Whole-app visual review                     | M4        | 24, 40, 41, 42, 43, 44, 28, 26c          | T1   | done          | this merge          |                                |
| WP-32a Push core with a mock APNs server          | M5        | 09, 10, 14, 37                           | T3   | lean          | this merge          |                                |
| WP-32b Key storage on the Mac                     | M5        | 32a                                      | T3   | lean          | this merge          |                                |
| WP-33 Push on the phone side                      | M5        | 16, 17, 24, 32a, 40                      | T3   | lean          | this merge          |                                |
| WP-34a Release rehearsal without credentials      | M5        | 13, 32b, 33, 46, 64, M0 to M4 closed, O2 | T3   | todo          |                     |                                |
| WP-34b Signing and TestFlight                     | M5        | 34a, O19, O14, O20, O22                  | T3   | blocked (O19) |                     |                                |
| WP-35 Push on, device gate, measured budgets      | M5        | 34b, 32b, 64, 28, O20, O21               | T3   | blocked (O19) |                     |                                |
| WP-47 Head-to-head harness                        | M6        | 03, 04b, 07, 40, 64                      | T3   | dropped       |                     |                                |
| WP-48 Autopilot policy                            | M6        | 10, 61                                   | T3   | done          | `203fb1f`           | [fixed](../fork/audits/M1.md)  |
| WP-62 Autopilot admission                         | M6        | 09, 14, 48                               | T3   | lean          | with 49, 28         |                                |
| WP-49 Autopilot moves, waits and Undo             | M6        | 47, 62                                   | T3   | done          | `203fb1f`           | [fixed](../fork/audits/M1.md)  |
| WP-22 Mac surface spec                            | M6        | 17, 36, 37                               | T1   | lean          | with 49, 28         |                                |
| WP-50 Autopilot on the phone and the Mac          | M6        | 16, 22, 28, 43, 49                       | T2   | lean          | with 49, 28         |                                |
| WP-25a Checks: contract and server                | M7        | 09, 14, 37                               | T3   | upstream      |                     |                                |
| WP-51 GitHub: one inbox                           | M7        | 16, 17, 22, 25a, 26c, 43                 | T3   | upstream      |                     |                                |
| WP-52 Failure triage and bounded fixes            | M7        | 25a, 47, 51, 62                          | T3   | upstream      |                     |                                |
| WP-63 Preflight and the readiness line            | M7        | 52                                       | T3   | upstream      |                     |                                |
| WP-25c Checks section on the phone                | M7        | 16, 17, 25a, 63                          | T2   | upstream      |                     |                                |
| WP-25b Checks on the Mac                          | M7        | 22, 25a, 63                              | T2   | upstream      |                     |                                |
| WP-26a Review: findings adapter and server        | M8        | 09, 14, 26c, 37                          | T3   | upstream      |                     |                                |
| WP-53 Crews                                       | M8        | 09, 14, 26a, 37, 47, 62                  | T3   | lean          | crew guide          |                                |
| WP-23 Status page on the Mac                      | M8        | 22, 37                                   | T3   | upstream      |                     |                                |
| WP-27 Subagents on the Mac                        | M8        | 22, 37                                   | T3   | upstream      |                     |                                |
| WP-54 Crews on the phone and the Mac              | M8        | 23, 27, 42, 43, 53                       | T2   | lean          | crew guide          |                                |
| WP-26b Review on the Mac                          | M8        | 22, 26a, 53                              | T2   | upstream      |                     |                                |
| WP-55 Visible context                             | M9        | 09, 14, 43, 47, 49                       | T3   | upstream      | on by default       |                                |
| WP-56 Context on the phone and the Mac            | M9        | 16, 17, 22, 55                           | T2   | upstream      | on by default       |                                |
| WP-57 Toolbox: what every agent has loaded        | M10       | 09, 14, 37, 47, 61, 62                   | T3   | upstream      |                     |                                |
| WP-58 Tools on the phone and the Mac              | M10       | 16, 17, 22, 24, 57                       | T2   | upstream      |                     |                                |
| WP-29 Capability list and unknown-event fallback  | M11       | 09, 17, 47                               | T2   | dropped       |                     |                                |
| WP-30 Radar                                       | M11       | 09                                       | T3   | lean          | `fork-radar.yml`    |                                |
| WP-31 Hook and approval transparency              | M11       | 17, 29                                   | T2   | dropped       |                     |                                |
| WP-59 Checkpoints that cover shell edits          | M11       | 09, 47                                   | T3   | upstream      |                     |                                |
| WP-60 Sandbox with secrets blocked                | M11       | 14, 29, 47                               | T3   | dropped       |                     |                                |

A package becomes T3 if a spike makes it add a route, a privileged send or a rule that its row did not foresee.

## 4. What may run in parallel

At most three packages are `doing` at once, and one iOS archive or simulator build per machine. Two packages may run together when neither is in the other's Needs and none of these rules is broken:

| Shared thing                                                                                                                                                         | Rule                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fork/tool/**` core (transform, base, capture, verify, promote, sync)                                                                                                | One at a time: WP-01a, 01b, 02, 08. Other packages add their own new file under `fork/tool/` and do not edit the core                                                                                                                          |
| `fork/rules/**` and `fork/identity.json` (changing them rebuilds the base)                                                                                           | One at a time: WP-02, 04a, 05, 12, 36, 34a, 34b, and any rule repair. After it merges, every open branch rebases onto `main` and reruns `./fk verify` before continuing                                                                        |
| Captured seams in upstream files (`apps/mobile/src/Stack.tsx`, the server and web seams of WP-09, the run-creation calls of WP-62, the subagent panel seam of WP-27) | Only the owning package edits the seam. Everyone else registers tabs, thread sections, menu items and pages through `apps/mobile/src/fork/registry.ts` or `apps/web/src/fork/registry.ts`, one line each; if two branches add lines, keep both |
| Upstream services a flagship reuses (provider switching, context handoff, limit recovery, compaction, workflows, checkpoints, pull-request watching)                 | Called through a port and one adapter file each, never edited. A flagship that finds it must change one stops and records why; the change is then a captured seam with its own tier-3 audit, one at a time                                     |
| `fork/gates/role-effects.json`, `fork/gates/privileged-sends.json`                                                                                                   | Rows are only added. Packages that add rows merge one at a time, in table order, and the audit covers the row                                                                                                                                  |
| The selector in `packages/fork-inbox`                                                                                                                                | WP-37 owns it. A later package that needs a new state or string changes the selector in its own small commit, merged before its screens; never two such changes at once                                                                        |
| Lockfile, route tree and other derived files                                                                                                                         | Never merged by hand: after merging, run `./fk regen --derived`                                                                                                                                                                                |
| A sync candidate and the gate that judges it                                                                                                                         | Never in the same change (rule 8)                                                                                                                                                                                                              |

Safe together, as examples: WP-06 and 07 beside the privacy line (04a, 05), with WP-36's rule edits taking their turn; WP-61, WP-10 and WP-37 after WP-09; the phone screens of M4, each in its own folder under `apps/mobile/src/fork/`; WP-32a beside any M4 work; in phase 2, a flagship's server package beside the previous flagship's screens, and all of M11 beside anything. Each flagship keeps its server code in its own folder under `packages/fork-server/src/` and joins the selector through its own feed file.

## 5. What needs the owner

One list, in PLAN section 15: every decision and every action only the owner can take, with the phase where it is needed and what happens until then. Spending money, approving a release, Apple signing and anything irreversible or outward-facing are always the owner's. Everything else is decided by the executor.
