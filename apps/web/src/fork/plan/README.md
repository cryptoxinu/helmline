# Plan first, build when you say so

- **The Plan button**, right after the model (Shift+Tab in the message box). With it on, the agent reads, asks and proposes. It stays on for the thread until you build or tap it again, on the Mac and the phone alike, and after a restart. It cannot change while a turn runs, because a turn keeps the mode it began with. In a new thread it takes the model that planned last. A new thread that is opened from a planning one plans too, as in T3.
- **A plan is ready.** The bar on top of the message box says so. A reply asks for a change and brings the next plan, which takes the place of the one before. "Open" shows the plan alone, and "What changed" marks what is new and what is gone since the one before.
- **Build** turns Plan off, saves the access level you picked and starts the building in this thread with the whole plan. The server does all of it in one step or none of it. The arrow beside it chooses who builds and how hard it thinks: the planner goes on with what it knows, another model starts clean. Mac and phone remember the choice. When nothing starts, everything is as it was, your note too. A model without room left cannot be tapped, and another can be chosen.
- **A note for the builder** goes last and may ask for a crew.
- **Build takes the whole plan**, and the plan counts as built from then on, whatever the note says. To build a part first, ask for a plan of that part.
- **How far it is** has one source: the agent's own task list, which Build asks to keep to the plan's steps. T3 shows it on the Mac under Tasks; the phone has it in the bar.
- **An agent that cannot plan** would take a message and begin. While Plan is on, the Mac refuses to send it one and says so; the bar turns Plan off. It can still build a plan that another one made.

The rules are in `packages/fork-core/src/plan.ts`, `planBuild.ts` and `planChanges.ts`; what both apps read and send is in `adapters/plan.ts`, `adapters/builders.ts` and `adapters/planCommands.ts` there. The server's part is `apps/server/src/fork/plan`. Two settings hold the pair: `planPlanner` and `planBuilder`. Hooks: `fork/rules/plan.mjs`.
