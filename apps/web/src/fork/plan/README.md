# Plan first, build when you say so

- **The Plan button**, right after the model (Shift+Tab in the message box). With it on, the agent reads, asks and proposes. It stays on for the thread until you build or tap it again, on the Mac and the phone alike, and after a restart. It cannot change while a turn runs, because a turn keeps the mode it began with.
- **A plan is ready.** The bar on top of the message box says so. A reply asks for a change and brings the next version; Build builds the newest one.
- **Build** turns Plan off and starts the building. The arrow beside it chooses who builds: the planner goes on with what it knows, another model starts clean and gets the whole plan. Mac and phone remember the choice, and the model that planned last is offered when Plan goes on in a new thread.
- **An agent that cannot plan** says so on the button. It can still build.

The rules are in `packages/fork-core/src/plan.ts`; what both apps read and send is in `packages/fork-core/src/adapters/plan.ts`. Two settings hold the pair: `planPlanner` and `planBuilder`. Hooks: `fork/rules/plan.mjs`.
