import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as McpSchema from "effect/ai/McpSchema";
import { ServerConfig } from "../../../config.ts";
import { ThreadManagementService } from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Invocation from "../../../mcp/McpInvocationContext.ts";
import * as Access from "../../../mcp/McpToolAccess.ts";
import { checkpoint, request } from "./journal.ts";

export const planTool = Tool.make("orchestration_plan", {
  description:
    "Read this thread's private plan with {}. Save the full plan with its current revision (0 initially). Supply models with remaining percent for scheduling. Paths omitted means all writes, [] read only. On conflict reread. Never store secrets.",
  parameters: request,
  success: Schema.Struct({ result: Schema.String }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [Invocation.McpInvocationContext, ThreadManagementService, ServerConfig],
})
  .annotate(Tool.Title, "Update orchestration plan")
  .annotate(Tool.Destructive, true)
  .annotate(McpSchema.EnabledWhen, Invocation.hiddenFromOutsideClients);

const encode = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const failed = (message: string) =>
  new OrchestratorMcpFailure({ code: "orchestration_error", message });
export const planHandler = Access.actsAsCaller((input: typeof request.Type) =>
  Effect.gen(function* () {
    const { thread } = yield* Invocation.McpInvocationContext;
    if (!thread || thread.subagent)
      return yield* failed("Only the parent thread can update its plan.");
    const { stateDir } = yield* ServerConfig;
    return yield* Effect.try({
      try: () => ({
        result: encode(checkpoint(stateDir, thread.threadId, input)),
      }),
      catch: () =>
        failed(
          "Cannot read or save this plan. Check available storage, checkpoint size and unique task IDs.",
        ),
    });
  }),
);
