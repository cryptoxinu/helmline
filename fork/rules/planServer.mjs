// The hooks of plan mode in the server; see `apps/server/src/fork/plan`.
import { anchored } from "./identity-edits.mjs";

export const serverEdits = [
  // Only Claude puts its older plans away. Left open, one of them would wait for the person once Plan is on again.
  anchored(
    "plan-build-closes-older",
    "apps/server/src/orchestration-v2/Orchestrator.ts",
    /^ {4}const completeSourcePlan = [\s\S]*?^ {10}\}\);\n/m,
    `    const completeSourcePlan = (occurredAt: DateTime.Utc) =>
      Effect.forEach(
        sourcePlan === null ? [] : (sourcePlanProjection?.plans ?? []),
        (plan) =>
          plan.kind !== "proposed_plan" || plan.status !== "active"
            ? Effect.void
            : emit(
                events,
                command,
              )({
                type: "plan.updated",
                threadId: plan.threadId,
                ...(plan.runId === null ? {} : { runId: plan.runId }),
                nodeId: plan.nodeId,
                occurredAt,
                payload: {
                  ...plan,
                  status: plan.id === sourcePlan?.id ? "completed" : "superseded",
                },
              }),
        { discard: true },
      );
`,
  ),
  // Codex called a plan ready from its first words on, also one that was cut off by a stop or a restart.
  anchored(
    "plan-draft-until-whole",
    "apps/server/src/orchestration-v2/Adapters/CodexAdapter.ts",
    `                // A finished proposal stays active until Implement consumes it.
                status: "active",
`,
    `                // A finished proposal stays active until Implement consumes it.
                status: update.completed && !interrupted ? "active" : "draft",
`,
  ),
  // Agents from the ACP registry say neither that they can plan nor when a plan is done.
  anchored(
    "plan-not-for-registry",
    "packages/provider-acp-registry/src/server/driver.ts",
    "    continuation: { groupKey: input.continuationKey },\n",
    "    continuation: { groupKey: input.continuationKey },\n    showInteractionModeToggle: false,\n",
  ),
];
