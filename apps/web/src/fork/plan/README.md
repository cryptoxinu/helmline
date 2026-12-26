# Plan first, build when you say so

- **The Plan button**, right after the model (Shift+Tab in the message box). With it on, the agent reads, asks and proposes. It stays on for the thread until you build or tap it again, on the Mac and the phone alike, and after a restart. It cannot change while a turn runs, because a turn keeps the mode it began with.
- **A plan is ready.** The bar on top of the message box says so. A reply asks for a change and brings the next version, which takes the place of the one before; Build builds the newest one.
- **Build** turns Plan off, saves the access level you picked and starts the building. The arrow beside it chooses who builds: the planner goes on with what it knows, another model starts clean and gets the whole plan. Mac and phone remember the choice, and the model that planned last is offered when Plan goes on in a new thread. When nothing starts, everything is as it was, your note too.
- **Reading.** "Open", on the bar and below a plan, shows it alone, with a field for what should change. Every version stays: "What changed" marks what is new and what is gone since the one before, and Build builds the version that is open.
- **Part of a plan.** "Choose steps…" in the menu builds only those. Then the bar says how many are built and offers the rest. Steps of a turn that was stopped do not count.
- **While it is built**, the bar counts the steps in the agent's own task list and names the one at work.
- **An agent that cannot plan** would take a message and begin. While Plan is on, the Mac refuses to send it one and says so; the bar turns Plan off. It can still build a plan that another one made.

The rules are in `packages/fork-core/src/plan.ts`, `planBuild.ts`, `planSteps.ts` and `planChanges.ts`; what both apps read and send is in `adapters/plan.ts` and `adapters/planCommands.ts` there. The server's part is `apps/server/src/fork/plan`: a new plan replaces the older ones, and the refusal. Two settings hold the pair: `planPlanner` and `planBuilder`. Hooks: `fork/rules/plan.mjs`.
