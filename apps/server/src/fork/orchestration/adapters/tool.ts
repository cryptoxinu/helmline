import * as Clock from "effect/Clock";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as McpSchema from "effect/ai/McpSchema";
import { ProviderRegistry } from "../../../provider/ProviderRegistry.ts";
import { canRun, windowsFor } from "@t3tools/fork-core/adapters/modelAvailability";
import { ServerConfig } from "../../../config.ts";
import { ThreadManagementService } from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Invocation from "../../../mcp/McpInvocationContext.ts";
import * as Access from "../../../mcp/McpToolAccess.ts";
import { idleOwners } from "./claims.ts";
import { checkpoint, request } from "./journal.ts";

export const planTool = Tool.make("orchestration_plan", {
  description:
    "Read this thread's private plan with {}. Read 20 tasks at a time with offset=nextOffset. Create a plan with revision 0. Use patch with the current revision to replace only changed tasks by ID, pause, or update next and decisions. Use providerInstanceId/model as model id. Supply candidates with remaining null for automatic quota lookup, or omit for the current model. Paths omitted means all writes, [] read only. Claim with the assigned model, candidates and incremented attempts before launching. Use the matching launches entry’s clientRequestId and target for local delegate_task and save its returned taskId as owner. Keep attempted tasks. On conflict reread. Never store secrets.",
  parameters: request,
  success: Schema.Struct({ result: Schema.String }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    Invocation.McpInvocationContext,
    ThreadManagementService,
    ServerConfig,
    ProviderRegistry,
  ],
})
  .annotate(Tool.Title, "Update orchestration plan")
  .annotate(Tool.Destructive, true)
  .annotate(McpSchema.EnabledWhen, Invocation.hiddenFromOutsideClients);

const encode = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const failed = (message: string) =>
  new OrchestratorMcpFailure({ code: "orchestration_error", message });
export const planHandler = Access.actsAsCaller((input: typeof request.Type) =>
  Effect.gen(function* () {
    const { thread, capabilities } = yield* Invocation.McpInvocationContext;
    if (!capabilities.has("orchestration"))
      return yield* new OrchestratorMcpFailure({
        code: "capability_denied",
        message: "Plan access requires orchestration permission.",
      });
    if (!thread || thread.subagent)
      return yield* failed("Only the parent thread can update its plan.");
    const { stateDir } = yield* ServerConfig;
    const management = yield* ThreadManagementService;
    const shell = yield* management
      .getThreadShell(thread.threadId)
      .pipe(Effect.mapError(() => failed("Cannot read this thread.")));
    if (!shell || shell.deletedAt !== null || shell.delegatedFrom || shell.lineage.parentThreadId)
      return yield* failed("A live parent thread is required.");
    const providers = yield* (yield* ProviderRegistry).getProviders;
    const candidates = input.models ?? [
      { id: shell.modelSelection.instanceId + "/" + shell.modelSelection.model, remaining: null },
    ];
    const now = yield* Clock.currentTimeMillis;
    const models: Array<(typeof candidates)[number]> = [];
    for (const provider of providers) {
      const prefix = provider.instanceId + "/";
      if (!canRun(provider) || !candidates.some((c) => c.id.startsWith(prefix))) continue;
      if (
        !(yield* management.isProviderInstanceEnabledForProject({
          projectId: shell.projectId,
          instanceId: provider.instanceId,
        }))
      )
        continue;
      for (const candidate of candidates.filter((c) => c.id.startsWith(prefix))) {
        const slug = candidate.id.slice(prefix.length);
        if (!provider.models.some((m) => m.slug === slug)) continue;
        const windows = windowsFor(provider, slug).filter(
          (w) => w.resetsAt === null || w.resetsAt > now,
        );
        const remaining = windows.length
          ? Math.min(candidate.remaining ?? 100, ...windows.map((w) => 100 - w.usedPercent))
          : candidate.remaining;
        models.push({ ...candidate, remaining });
      }
    }
    const idle = yield* idleOwners(stateDir, thread.threadId, management).pipe(
      Effect.mapError(() => failed("Unable to reconcile active claims.")),
    );
    return yield* Effect.try({
      try: () => ({
        result: encode(
          checkpoint(stateDir, thread.threadId, { ...input, models }, shell.projectId, idle),
        ),
      }),
      catch: () =>
        failed(
          "Cannot read or save this plan. Check available storage, checkpoint size and unique task IDs.",
        ),
    });
  }),
);
