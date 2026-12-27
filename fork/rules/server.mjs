// Where the server itself calls into ours: `apps/server/src/fork/compose.ts`.
import { anchored } from "./identity-edits.mjs";

const SERVER = "apps/server/src/server.ts";
const STEER = "apps/server/src/orchestration-v2/ProviderTurnControlService.ts";
const STEER_TEST = "apps/server/src/orchestration-v2/ProjectionControlReads.test.ts";
const REPLAYS = "apps/server/testkit/ProviderReplayFixtures.ts";
const STEERED = "apps/server/testkit/fixtures/message_steering";
const START = "apps/desktop/src/backend/DesktopBackendConfiguration";
const LAUNCH = "apps/server/src/serverStartup.ts";
const LAUNCH_IMPORT = 'import * as ServerConfig from "./config.ts";\n';
const LOCK =
  "    const ownership = yield* ServerOwnership.acquireServerOwnership(config.serverRuntimeStatePath);\n";
const CODEX = "apps/server/src/orchestration-v2/Adapters/CodexAdapter.ts";
const CODEX_IMPORT = 'import { ServerConfig } from "../../config.ts";\n';
const STORE = "apps/server/src/orchestration-v2/ProjectionStore.ts";
const AGY = "apps/server/src/provider/antigravityUsageLimits.ts";
const AGY_TEST = "apps/server/src/provider/antigravityUsageLimits.test.ts";
const after = (id, line, more) => anchored(id, SERVER, line, `${line}${more}`);

export const edits = [
  after(
    "server-import",
    'import * as HostProcess from "@t3tools/shared/HostProcess";\n',
    'import * as ForkServer from "./fork/compose.ts";\n',
  ),
  // Outside everything else, so that nothing answers a stranger first; see `fork/internet`.
  after(
    "internet-guard",
    "  Layer.provide(ServerHttp.layerHttpCompression),\n",
    "  Layer.provide(ForkServer.layerGuard.pipe(Layer.provide(layerServerSettings))),\n",
  ),
  // After the lock on this home, before anything opens the database; see `fork/backup`.
  anchored(
    "backup-before-upgrade-import",
    LAUNCH,
    LAUNCH_IMPORT,
    `${LAUNCH_IMPORT}import { copyBeforeUpgrade } from "./fork/composeStart.ts";\n`,
  ),
  anchored("backup-before-upgrade", LAUNCH, LOCK, `${LOCK}    yield* copyBeforeUpgrade;\n`),
  // An alert waits for a thread's new name instead of saying the old one; see `fork/push`.
  anchored(
    "alert-names-type",
    STORE,
    '    | "runningSubagentCount"\n  >;\n\ntype ShellThreadRow',
    '    | "runningSubagentCount"\n    | "titleRegeneration"\n    | "lastErrorClass"\n  >;\n\ntype ShellThreadRow',
  ),
  anchored(
    "alert-names",
    STORE,
    "              title: state.thread.title,\n              lineage: state.thread.lineage,\n",
    `              title: state.thread.title,
              titleRegeneration: state.thread.titleRegeneration ?? null,
              lastErrorClass: state.lastErrorClass,
              lineage: state.thread.lineage,
`,
  ),
  // Codex starts a tool's server at its first use only when nothing in its settings belongs to one thread. Upstream
  // sees to that for the browsers; see `fork/tools` for Apple's tools, which are as heavy.
  anchored(
    "codex-tools-on-demand-import",
    CODEX,
    CODEX_IMPORT,
    `${CODEX_IMPORT}import { startsOnDemand } from "../../fork/tools/contract.ts";\n`,
  ),
  anchored(
    "codex-tools-on-demand",
    CODEX,
    "=>\n  Array.isArray(server.args) &&\n  BROWSER_MCP_START.test(",
    "=>\n  startsOnDemand(server) ||\n  Array.isArray(server.args) &&\n  BROWSER_MCP_START.test(",
  ),
  // Google still sends a number for a limit that does not count for now, such as the short one of a used-up week.
  anchored(
    "antigravity-limit-off-field",
    AGY,
    "  remaining_fraction: Schema.optional(Schema.Number),\n",
    "  remaining_fraction: Schema.optional(Schema.Number),\n  disabled: Schema.optional(Schema.Boolean),\n",
  ),
  anchored(
    "antigravity-limit-off",
    AGY,
    "      if (fraction === undefined || !Number.isFinite(fraction)) continue;\n",
    "      if (bucket.disabled || fraction === undefined || !Number.isFinite(fraction)) continue;\n",
  ),
  anchored(
    "antigravity-limit-off-test",
    AGY_TEST,
    `              reset_time: "1970-01-01T00:00:00Z",
            },
`,
    `              reset_time: "1970-01-01T00:00:00Z",
            },
            {
              id: "3p-weekly",
              name: "Weekly Limit Remaining",
              window: "weekly",
              disabled: true,
              remaining_fraction: 0.93,
            },
`,
  ),
  // A message that reaches an agent in its work adds to the task; see `fork/inbox`.
  anchored(
    "steer-adds-import",
    STEER,
    'import { projectComposerContextForProvider } from "@t3tools/shared/composerContextReferences";\n',
    'import { steerText } from "@t3tools/fork-core/steer";\nimport { projectComposerContextForProvider } from "@t3tools/shared/composerContextReferences";\n',
  ),
  anchored(
    "steer-adds",
    STEER,
    `                text: withMessageSenderNote(
                  message,
                  projectComposerContextForProvider({
                    text: message.text,
                    records: message.context?.records ?? [],
                  }),
                ),`,
    `                text: steerText(
                  withMessageSenderNote(
                    message,
                    projectComposerContextForProvider({
                      text: message.text,
                      records: message.context?.records ?? [],
                    }),
                  ),
                  message,
                ),`,
  ),
  // The stories ask what the person wrote; `fork-core/steer.test.ts` asks what stands above it.
  anchored(
    "story-steer-text",
    "apps/server/testkit/story/StubAdapter.ts",
    "              text: steer.message.text,",
    '              text: steer.message.text.replace(/^\\[Helmline: this arrived [^\\]]*\\]\\n\\n/, ""),',
  ),
  anchored(
    "test-steer-adds-import",
    STEER_TEST,
    'import * as Effect from "effect/Effect";\n',
    'import { steerText } from "@t3tools/fork-core/steer";\nimport * as Effect from "effect/Effect";\n',
  ),
  anchored(
    "test-steer-adds",
    STEER_TEST,
    'assert.deepEqual(calls, ["interrupt", "Use the smaller fix.", "reply"]);',
    'assert.deepEqual(calls, ["interrupt", steerText("Use the smaller fix."), "reply"]);',
  ),
  anchored(
    "test-steer-adds-again",
    STEER_TEST,
    '        "interrupt",\n        "Use the smaller fix.",\n',
    '        "interrupt",\n        steerText("Use the smaller fix."),\n',
  ),
  anchored(
    "replay-steer-adds-import",
    REPLAYS,
    'import { provideDeterministicTestRuntime } from "./DeterministicRuntime.ts";\n',
    'import { withSteerNote } from "../src/fork/inbox/adapters/recordings.testkit.ts";\nimport { provideDeterministicTestRuntime } from "./DeterministicRuntime.ts";\n',
  ),
  anchored(
    "replay-steer-adds-prompt",
    REPLAYS,
    "  materializeFixtureInput,\n  type OrchestratorFixtureInput,",
    "  MESSAGE_STEERING_STEER_PROMPT,\n  materializeFixtureInput,\n  type OrchestratorFixtureInput,",
  ),
  anchored(
    "replay-steer-adds",
    REPLAYS,
    "  const rawTranscript = input.transformTranscript?.(recordedTranscript) ?? recordedTranscript;\n",
    `  const rawTranscript = withSteerNote(
    input.transformTranscript?.(recordedTranscript) ?? recordedTranscript,
    MESSAGE_STEERING_STEER_PROMPT,
  );\n`,
  ),
  anchored(
    "replay-steer-adds-pi-import",
    `${STEERED}/pi_output.ts`,
    'import type { ProviderReplayTranscript } from "@t3tools/contracts/orchestrationV2";\n',
    'import type { ProviderReplayTranscript } from "@t3tools/contracts/orchestrationV2";\nimport { steerText } from "@t3tools/fork-core/steer";\n',
  ),
  anchored(
    "replay-steer-adds-pi",
    `${STEERED}/pi_output.ts`,
    '[MESSAGE_STEERING_STEER_PROMPT, "steer"]',
    '[steerText(MESSAGE_STEERING_STEER_PROMPT), "steer"]',
  ),
  // The certificates that the computer trusts, as in a browser. A virus scanner or a company network
  // that signs connections again would otherwise cut the server off from the internet.
  anchored(
    "system-certificates",
    `${START}.ts`,
    '      args: [\n        ...(environment.isPackaged ? ["--require"',
    '      args: [\n        "--use-system-ca",\n        ...(environment.isPackaged ? ["--require"',
  ),
  anchored(
    "test-system-certificates",
    `${START}.test.ts`,
    'assert.deepEqual(first.args.slice(0, 3), [\n          "--require",',
    'assert.deepEqual(first.args.slice(0, 4), [\n          "--use-system-ca",\n          "--require",',
  ),
  // Keep a deliberate Queue separate from an automatic send waiting for a busy provider. A Steer for
  // one run is as deliberate: too late for it, it must not be steered into the next.
  anchored(
    "inbox-queue-intent",
    "packages/client-runtime/src/operations/commands.ts",
    /  const dispatchMode =\n( +requestedMode === "queue"\n[\s\S]*?) +\.\.\.\(requestedMode !== "queue" \? \{ deliveryIntent: requestedMode \} : \{\}\),\n/,
    `  const targetRunId = requestedMode === "steer" ? input.steerRunId : undefined;
  const dispatchMode =
    targetRunId !== undefined
      ? ({ type: "steer_active", targetRunId } as const)
      : $1      ...(requestedMode === "queue" || targetRunId !== undefined
        ? { explicitQueue: true as const }
        : { deliveryIntent: requestedMode }),
`,
  ),
  anchored(
    "test-inbox-queue-intent",
    "packages/client-runtime/src/operations/commands.test.ts",
    "          dispatchMode: { type: expectedType },\n",
    '          dispatchMode: { type: expectedType },\n          ...(mode === "queue" ? { explicitQueue: true } : {}),\n',
  ),
  // The server alone knows which signed-in phone writes itself down; see `fork/push`.
  anchored(
    "phones-have-a-session",
    "apps/server/src/ws.ts",
    "            const nextPatch = { ...patch, ...(deviceHosts ? { deviceHosts } : {}) };\n",
    `            const nextPatch = {
              ...phonesFrom(patch, currentSession),
              ...(deviceHosts ? { deviceHosts } : {}),
            };\n`,
  ),
];
