# Plan first, on the server

- **A new plan replaces the older ones** (`adapters/replaced.ts`). Upstream leaves that to each agent; with most of them old plans stayed open and were offered for building. They stay readable. This happens once the new plan is written to its end, so half a plan replaces nothing, and a plan that was built stays built. Hooks: `plan-replaces` and `plan-stays-built` in `fork/rules/plan.mjs`.
- **Plan never builds** (`adapters/canPlan.ts`). An agent without a planning mode would take the message and begin. While Plan is on, a person's message to such an agent is refused with a sentence that says what to do. The same goes for moving a waiting message to such an agent, and autopilot does not continue there. Reports of helpers and other agents still arrive.

What people see: [Plan first, build when you say so](../../../../web/src/fork/plan/README.md).
