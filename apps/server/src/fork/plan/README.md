# Plan first, on the server

- **A new plan replaces the older ones** (`adapters/replaced.ts`). Upstream leaves that to each agent; with most of them old plans stayed open and were offered for building. They stay readable. It happens when the new plan is written to its end; one that is cut off becomes a draft and replaces nothing.
- **What was built stays known** (`adapters/builtParts.ts`). A plan keeps which steps were built and by which turn (`builtParts`), because a thread that is opened again loads only its last turns.
- **Taking a thread back** (`adapters/takenBack.ts`) makes the plan before it the plan again, and what was built and taken back is not built.
- **Agents that speak ACP** send a plan whole and never say that it is done, so each one counts as written.
- **Plan never builds** (`adapters/canPlan.ts`). An agent without a planning mode would take the message and begin. While Plan is on, a person's message to such an agent is refused with a sentence that says what to do. The same goes for moving a waiting message to such an agent, and autopilot does not continue there. Reports of helpers and other agents still arrive.

Hooks: `fork/rules/planServer.mjs`. What people see: [Plan first, build when you say so](../../../../web/src/fork/plan/README.md).
