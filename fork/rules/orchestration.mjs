import { anchored } from "./identity-edits.mjs";

const root = "apps/server/src/";
const tools = root + "mcp/toolkits/orchestrator/";
const start = root + "orchestration-v2/ProviderTurnStartService.ts";
const adapter = "../../../fork/orchestration/adapters/tool.ts";
const context = "          const context = [delivery.context, sideChatContext, turnContext]";
export const edits = [
  anchored(
    "plan-roundtrip",
    root + "mcp/OrchestratorMcpToolkit.integration.test.ts",
    '        const delegatedCall = yield* invoke("delegate_task", {',
    `        const saved = yield* invoke("orchestration_plan", {
          revision: 0, plan: {goal: "Ship", decisions: "", next: "Test", paused: true, tasks: []},
        });
        expect(saved.isError).not.toBe(true);
        const restored = yield* invoke("orchestration_plan", {});
        expect(restored.structuredContent).toMatchObject({result: expect.stringContaining('"goal":"Ship"')});
        const delegatedCall = yield* invoke("delegate_task", {`,
  ),
  anchored(
    "plan-tool-import",
    tools + "tools.ts",
    'import * as Tool from "effect/ai/Tool";',
    `import * as Tool from "effect/ai/Tool";
import { planTool } from "${adapter}";`,
  ),
  anchored(
    "plan-tool",
    tools + "tools.ts",
    "  DelegateTaskTool,",
    "  planTool,\n  DelegateTaskTool,",
  ),
  anchored(
    "plan-handler-import",
    tools + "handlers.ts",
    'import { OrchestratorToolkit } from "./tools.ts";',
    `import { OrchestratorToolkit } from "./tools.ts";
import { planHandler } from "${adapter}";`,
  ),
  anchored(
    "plan-handler",
    tools + "handlers.ts",
    "const handlers = {",
    "const handlers = {\n  orchestration_plan: planHandler,",
  ),
  anchored(
    "plan-start-import",
    start,
    'import * as ServerConfig from "../config.ts";',
    `import * as ServerConfig from "../config.ts";
import { brief as orchestrationBrief } from "../fork/orchestration/brief.ts";`,
  ),
  anchored(
    "plan-start",
    start,
    context,
    `          const coordination = providerMessage.createdBy === "user" &&
            providerMessage.scheduledTaskId === undefined && !providerMessage.notification &&
            !projection.thread.lineage.parentThreadId && !projection.thread.delegatedFrom &&
            projection.thread.interactionMode !== "plan" && !compact && !slashCommand && !goalCommand &&
            run.outputSchema === undefined ? orchestrationBrief(providerMessage.text) : "";
          const context = [delivery.context, sideChatContext, turnContext, coordination]`,
  ),
];
