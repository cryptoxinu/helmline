# Plan first, on the server

- **Plan never builds** (`adapters/canPlan.ts`). An agent without a planning mode would take the message and begin. While Plan is on, a person's message to such an agent is refused with a sentence that says what to do. The same goes for moving a waiting message to such an agent, and autopilot does not continue there. Reports of helpers and other agents still arrive.
- **A build is one step.** Plan goes off and the picked access is saved together with the message, or nothing changes. The server says that it can (`planBuild`). Towards an older one the apps do not build and ask for an update; an older app still does it in steps.
- **A build closes the older plans** too. Only Claude puts its older plans away; one of Codex's would wait for you again the next time Plan is on. Only the newest open plan can be built. A device that still shows an older one is told that it is out of date, and Plan stays on. The same goes while a message is at work or waits in the thread, as it may change the plan.
- **A plan of Codex is a draft** until it is written to its end, so one that is stopped halfway is never offered.
- **Agents from the ACP registry** cannot plan here. They say neither that they can nor when a plan is done. They can build one.

Hooks: `fork/rules/planServer.mjs`. What people see: [Plan first, build when you say so](../../../../web/src/fork/plan/README.md).
