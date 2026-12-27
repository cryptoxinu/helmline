import { anchored } from "./identity-edits.mjs";

const root = "apps/server/src/";
const tools = root + "mcp/toolkits/orchestrator/";
const integration = root + "mcp/OrchestratorMcpToolkit.integration.test.ts";
const service = root + "mcp/OrchestratorMcpService.ts";
const start = root + "orchestration-v2/ProviderTurnStartService.ts";
const adapter = "../../../fork/orchestration/adapters/tool.ts";
const presentation = "packages/shared/src/t3McpToolPresentation.ts";
const summary = "packages/client-runtime/src/t3ToolSummary.ts";
const context = "      const turnContext = [";
export const edits = [
  anchored(
    "plan-summary-action",
    presentation,
    '  | "delegate"',
    '  | "orchestration-plan"\n  | "delegate"',
  ),
  anchored(
    "plan-presentation",
    presentation,
    "  delegate_task: tool(",
    `  orchestration_plan: tool(["Check", "Checking", "Checked", "the orchestration plan"], "orchestration-plan"),
  delegate_task: tool(`,
  ),
  anchored(
    "plan-outcome",
    summary,
    '  if (\n    action !== "create-pr" &&',
    `  if (action === "orchestration-plan") return summarizeT3ToolCalls(action, [call], resolve).label;
  if (
    action !== "create-pr" &&`,
  ),
  anchored(
    "plan-summary",
    summary,
    '    case "delegate": {',
    `    case "orchestration-plan": {
      const write = completed.findLast(({input}) => input?.patch !== undefined || input?.plan !== undefined);
      const result = readResult(write?.output?.result).data;
      if (!done) label = "Tried to check the orchestration plan";
      else if (result?.conflict === true) label = "Plan update conflicted";
      else if (typeof result?.revision === "number") label = "Updated the orchestration plan";
      else label = "Checked the orchestration plan";
      break;
    }
    case "delegate": {`,
  ),
  anchored(
    "plan-launch-import",
    service,
    'import * as ServerConfig from "../config.ts";',
    `import * as ServerConfig from "../config.ts";
    import {derive as planIds} from "@t3tools/provider-core/server/IdAllocator";
    import {checkLaunch} from "../fork/orchestration/adapters/launch.ts";`,
  ),
  anchored(
    "plan-launch-root",
    service,
    "const { attachmentsDir } = yield* ServerConfig.ServerConfig;",
    "const { attachmentsDir, stateDir: planRoot } = yield* ServerConfig.ServerConfig;",
  ),
  anchored(
    "plan-local-only",
    service,
    "        // The task's child runs as an ordinary thread there; this thread keeps the task.",
    `        if(input.clientRequestId?.startsWith("coord:")) return yield* failure("invalid_request", "Plan launch keys are local. Use ordinary delegation for a remote task.");
        // The task's child runs as an ordinary thread there; this thread keeps the task.`,
  ),
  anchored(
    "plan-launch-replay",
    service,
    "      const isRetryOfAcceptedDelegation = yield* threadManagement.hasReceipt(commandId);",
    `      const coordinated = key.startsWith("coord:");
      if (coordinated && (yield* threadManagement.hasAcceptedReceipt(commandId))) {
        const previous = planIds.delegatedTaskNode({ commandId });
        return yield* input.mode === "wait" ? awaitTask(scope, previous, key, input.timeoutMs) : readTask(scope, previous, false, true);
      }
      const isRetryOfAcceptedDelegation = yield* threadManagement.hasReceipt(commandId);`,
  ),
  anchored(
    "plan-launch-check",
    service,
    "          // ThreadManagementService.dispatch is the chokepoint for this command",
    `          if (coordinated) yield* restore(checkLaunch(planRoot, parent.thread.id, parent.thread.projectId, key, target.modelSelection, threadManagement));
          // ThreadManagementService.dispatch is the chokepoint for this command`,
  ),
  anchored(
    "plan-claim-fixture",
    integration,
    'import * as ServerConfig from "../config.ts";',
    `import * as ServerConfig from "../config.ts";
    import {checkpoint as reservePlan} from "../fork/orchestration/adapters/journal.ts";`,
  ),
  anchored(
    "plan-claim-use",
    integration,
    'clientRequestId: "delegate-codex-replay-1",',
    "clientRequestId: launch.clientRequestId,",
  ),
  anchored(
    "plan-claim-replay",
    integration,
    "        expect(delegatedStart.childRunId).not.toBeNull();",
    `        expect(delegatedStart.childRunId).not.toBeNull();
        const paused = yield* invoke("orchestration_plan",{revision:2,patch:{paused:true}});
        expect(paused.isError).not.toBe(true);
        const repeated = yield* invoke("delegate_task", {
          task: delegatedPrompt, target: launch.target, clientRequestId: launch.clientRequestId,
        }, {...invocation,requestNamespace:"after-handoff"});
        const replayed = yield* decodeDelegateTaskResult(repeated.structuredContent).pipe(Effect.orDie);
        expect(replayed.taskId).toBe(delegatedStart.taskId);
        expect(replayed.childThreadId).toBe(delegatedStart.childThreadId);`,
  ),
  anchored(
    "plan-roundtrip",
    root + "mcp/OrchestratorMcpToolkit.integration.test.ts",
    '        const delegatedCall = yield* invoke("delegate_task", {',
    `        const refused = yield* invoke("orchestration_plan", {}, {...invocation, capabilities: new Set()});
        expect(refused.isError).toBe(true);
        const saved = yield* invoke("orchestration_plan", {
          revision: 0, plan: {goal: "Ship", decisions: "", next: "Test", paused: true, tasks: []},
        });
        expect(saved.isError).not.toBe(true);
        const restored = yield* invoke("orchestration_plan", {});
        expect(restored.structuredContent).toMatchObject({result: expect.stringContaining('"goal":"Ship"')});
        const invalid = yield* invoke("delegate_task", {
          task: delegatedPrompt, clientRequestId: "coord:missing",
        });
        expect(invalid.isError).toBe(true);
        // Seed an already reserved claim so this replay does not depend on the test host's load.
        const reserved = reservePlan((yield* ServerConfig.ServerConfig).stateDir,parentThreadId,{
          revision:1,patch:{paused:false,tasks:[{id:"test",title:"Inspect",status:"running",
          attempts:1, model:codexInstanceId+"/"+codexModel}]}
        },projectId);
        const launch = reserved.launches?.[0];
        if (!launch) throw new Error("Missing delegation key");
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
import { coordination } from "../fork/orchestration/adapters/resume.ts";`,
  ),
  anchored(
    "plan-launch-identity",
    root + "mcp/OrchestratorMcpService.ts",
    '      "command",\n      "mcp",\n      stablePart(input.scope.requestNamespace),\n      stablePart(input.operation),',
    `      "command",
      "mcp",
      stablePart(input.operation === "delegate-task" && input.scope.thread && input.requestKey.startsWith("coord:")
        ? "coord:" + input.scope.thread.threadId : input.scope.requestNamespace),
      stablePart(input.operation),`,
  ),
  anchored(
    "plan-state",
    start,
    "    const launches = yield* DelegateLaunches.DelegateLaunches;",
    `    const { stateDir: planRoot } = yield* ServerConfig.ServerConfig;
    const launches = yield* DelegateLaunches.DelegateLaunches;`,
  ),
  anchored(
    "plan-start",
    start,
    context,
    `      const turnContext = [
        providerMessage.createdBy === "user" && providerMessage.scheduledTaskId === undefined &&
        !providerMessage.notification && !projection.thread.lineage.parentThreadId &&
        !projection.thread.delegatedFrom && projection.thread.interactionMode !== "plan" &&
        !slashCommand && !goalCommand && !compactionMessageIds().has(run.userMessageId) &&
        run.outputSchema === undefined
          ? coordination(planRoot, projection.thread.id, providerMessage.text, manualResume || resumeSource !== undefined, { run, runs: projection.runs, pending: handoffs.length > 0 })
          : "",`,
  ),
];
