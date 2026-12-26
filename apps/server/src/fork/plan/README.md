# Plan first, on the server

- **A new plan replaces the older ones** (`adapters/replaced.ts`). Upstream leaves that to each agent; with most of them old plans stayed open and were offered for building. They stay readable. Hook: `plan-replaces` in `fork/rules/plan.mjs`.
- **Plan never builds** (`adapters/canPlan.ts`). An agent without a planning mode would take the message and begin. While Plan is on, a person's message to such an agent is refused with a sentence that says what to do. Reports of helpers and other agents still arrive.

What people see: [Plan first, build when you say so](../../../../web/src/fork/plan/README.md).
