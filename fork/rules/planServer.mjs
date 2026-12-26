// The hooks of plan mode in the server; see `apps/server/src/fork/plan`.
import { anchored } from "./identity-edits.mjs";

const INGEST = "apps/server/src/orchestration-v2/ProviderEventIngestor.ts";
const INGEST_IMPORT = 'import { boundFileChangeForStorage } from "./WireProjection.ts";\n';
const INGEST_ITEM = `              return [
                yield* makeDomainEvent(input, {
                  type: "turn-item.updated",
                  threadId: input.event.turnItem.threadId,
`;
const INGEST_NORMALIZE = "    const normalize: (\n      input: ProviderEventIngestInput,\n";
const INGEST_ENDED = "                ...(yield* endRootProviderTurn(input, input.event)),\n";

const PLAN_FIELD = `    kind: Schema.Literal("proposed_plan"),
    markdown: Schema.String,
`;
const ROLLBACK = "apps/server/src/orchestration-v2/CheckpointRollbackService.ts";
const ROLLBACK_IMPORT = 'import { ProjectionStoreV2 } from "./ProjectionStore.ts";\n';
const ROLLBACK_RUNS =
  "          const rootNodesById = new Map(freshContext.rootNodes.map((node) => [node.id, node]));\n";

// Agents that speak ACP send a plan whole each time and never say that it is done; one they take back is no plan.
const ACP = "packages/provider-acp/src/server/adapter.ts";
const ACP_ENDED =
  '          const completed = plan.status === "completed" || plan.status === "superseded";\n';
const ACP_STATUS = `              status: completed ? "completed" : "running",
              title: null,
              startedAt: planState.startedAt,
`;

const RECOVERY = "apps/server/src/orchestration-v2/ProviderRuntimeRecoveryService.ts";
const RECOVERY_IMPORT = 'import * as EventSink from "./EventSink.ts";\n';
const RECOVERY_ITEM =
  "          // Cut native subagents do not resume; record them for the continuation to restart.\n";

export const serverEdits = [
  anchored(
    "plan-replaces-import",
    INGEST,
    INGEST_IMPORT,
    `${INGEST_IMPORT}import { recordPart } from "../fork/plan/adapters/builtParts.ts";
import { keepBuilt, type ProposedPlan, recordWritten } from "../fork/plan/adapters/replaced.ts";\n`,
  ),
  anchored(
    "plan-replaces",
    INGEST,
    INGEST_ITEM,
    `              return [
                ...(yield* recordWritten(
                  projections.getThreadRecords,
                  input.event.turnItem,
                  planEvent(input),
                )),
${INGEST_ITEM.slice(INGEST_ITEM.indexOf("\n") + 1)}`,
  ),
  anchored(
    "plan-stays-built",
    INGEST,
    "                    }\n                  : plan;\n",
    "                    }\n                  : yield* keepBuilt(projections, plan);\n",
  ),
  anchored(
    "plan-event",
    INGEST,
    INGEST_NORMALIZE,
    `    const planEvent = (input: ProviderEventIngestInput) => (plan: ProposedPlan) =>
      makeDomainEvent(input, {
        type: "plan.updated",
        threadId: plan.threadId,
        payload: plan,
        runId: plan.runId,
        nodeId: plan.nodeId,
      });

${INGEST_NORMALIZE}`,
  ),
  anchored(
    "plan-keeps-parts",
    INGEST,
    INGEST_ENDED,
    `${INGEST_ENDED}                ...(yield* recordPart(
                  projections,
                  { threadId: input.threadId, runId: input.runId, status: input.event.status },
                  planEvent(input),
                )),
`,
  ),
  anchored(
    "plan-parts-field",
    "packages/contracts/src/orchestrationV2.ts",
    PLAN_FIELD,
    `${PLAN_FIELD}    /** Helmline: the steps that were built on their own, and by which turn. */
    builtParts: Schema.optional(
      Schema.Array(Schema.Struct({ runId: RunId, steps: Schema.Array(Schema.String) })),
    ),
`,
  ),
  anchored(
    "plan-taken-back-import",
    ROLLBACK,
    ROLLBACK_IMPORT,
    `import { whenTakenBack } from "../fork/plan/adapters/takenBack.ts";\n${ROLLBACK_IMPORT}`,
  ),
  anchored(
    "plan-taken-back",
    ROLLBACK,
    ROLLBACK_RUNS,
    `          const planned = yield* projections.getThreadRecords(
            input.threadId,
            ["plans", "runs", "turnItems"],
            { turnItemTypes: ["proposed_plan"] },
          );
          const going = freshContext.runsToRollback.map(({ id }) => id);
          for (const plan of whenTakenBack(planned, going)) {
            events.push(
              yield* makeEvent({
                type: "plan.updated",
                threadId: input.threadId,
                ...(plan.runId === null ? {} : { runId: plan.runId }),
                nodeId: plan.nodeId,
                providerInstanceId: providerThread.providerInstanceId,
                occurredAt: now,
                payload: plan,
              }),
            );
          }
${ROLLBACK_RUNS}`,
  ),
  anchored(
    "plan-whole-each-time",
    ACP,
    ACP_ENDED,
    ACP_ENDED.replace('"superseded";', '"superseded" || plan.kind === "proposed_plan";'),
  ),
  anchored(
    "plan-given-up",
    ACP,
    ACP_STATUS,
    ACP_STATUS.replace(
      'completed ? "completed" : "running"',
      `plan.kind === "proposed_plan" && plan.status === "superseded"
                  ? "cancelled"
                  : completed
                    ? "completed"
                    : "running"`,
    ),
  ),
  anchored(
    "plan-cut-by-restart-import",
    RECOVERY,
    RECOVERY_IMPORT,
    `${RECOVERY_IMPORT}import { recordWritten } from "../fork/plan/adapters/replaced.ts";\n`,
  ),
  anchored(
    "plan-cut-by-restart",
    RECOVERY,
    RECOVERY_ITEM,
    `          const cutPlans = yield* recordWritten(
            projections.getThreadRecords,
            cancelledItem(item, now),
            (plan) =>
              Effect.map(allocateEventId(), (id) => ({
                id,
                type: "plan.updated" as const,
                threadId: plan.threadId,
                ...(plan.runId === null ? {} : { runId: plan.runId }),
                nodeId: plan.nodeId,
                providerInstanceId: run.providerInstanceId,
                occurredAt: now,
                payload: plan,
              })),
          ).pipe(
            Effect.mapError(
              (cause) =>
                new ProviderRuntimeRecoveryError({
                  operation: "reconcile",
                  threadId: projection.thread.id,
                  cause,
                }),
            ),
          );
          events.push(...cutPlans);
${RECOVERY_ITEM}`,
  ),
];
