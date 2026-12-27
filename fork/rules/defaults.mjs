// What is switched on from the start here and is off, or hidden among experiments, upstream.
import { anchored } from "./identity-edits.mjs";

const SETTINGS = "packages/contracts/src/settings.ts";

const SAVING_TEST = "apps/web/src/components/settings/scopedSettings.test.ts";

const PANEL_TEST = "apps/web/src/components/chat/ThreadDetailsPanel.browser.test.tsx";

const DETAILS = "apps/web/src/components/chat/threadDetailsItems.ts";

const MCP_TEST = "apps/server/src/mcp/McpHttpServer.test.ts";

const LAYERS_TEST = "apps/web/src/components/settings/SettingInheritance.test.ts";

const on = (key) =>
  anchored(
    `default ${key}`,
    SETTINGS,
    `${key}: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false)))`,
    `${key}: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true)))`,
  );

export const edits = [
  // How full the conversation is and what is left on the account, beside every thread.
  on("threadDetailsUsageEnabled"),
  // The list of the panel's parts has its own defaults, and "Restore defaults" goes by those.
  anchored(
    "details-usage-shown",
    DETAILS,
    `label: msg("Usage limits"), defaultVisible: false`,
    `label: msg("Usage limits"), defaultVisible: true`,
  ),
  anchored(
    "details-context-shown",
    DETAILS,
    `label: msg("Context window"), defaultVisible: false`,
    `label: msg("Context window"), defaultVisible: true`,
  ),
  anchored(
    "details-restore",
    DETAILS,
    "threadDetailsUsageEnabled: false,",
    "threadDetailsUsageEnabled: true,",
  ),
  // Steps that run one after another across agents, with a person's approval in between.
  on("workflowsEnabled"),
  // A thread that stopped at a limit goes on when it refills.
  on("autoResumeLimitedThreads"),
  // A tour of a pull request, written only when someone asks for it.
  on("reviewGuidesEnabled"),
  // Reports go to upstream's team; here nobody receives them, so agents are not told to write any.
  anchored(
    "no-feedback",
    SETTINGS,
    /(mode: AgentFeedbackMode\.pipe\(\s*Schema\.withDecodingDefaultKey\(Effect\.succeed\()"on-request"/,
    `$1"off"`,
  ),
  anchored(
    "test-feedback",
    MCP_TEST,
    `expect((yield* settings.getSettings).agentFeedback.mode).toBe("on-request");`,
    `yield* settings.updateSettings({ agentFeedback: { mode: "on-request" } });`,
  ),
  // This one sets the value that is not the default.
  anchored(
    "test-feedback-set",
    LAYERS_TEST,
    `agentFeedback: { mode: "off" as const }`,
    `agentFeedback: { mode: "on-request" as const }`,
  ),
  anchored(
    "test-feedback-shown",
    LAYERS_TEST,
    `["environment", "Off", true],\n      ["built-in", "When I ask", false],`,
    `["environment", "When I ask", true],\n      ["built-in", "Off", false],`,
  ),
  // This test saves the value that is not the default, and then the one that is.
  anchored(
    "test-same-value",
    SAVING_TEST,
    /\{ reviewGuidesEnabled: false \}\),(\s+)upgradedLaptop\(\{\}\)/,
    "{ reviewGuidesEnabled: true }),$1upgradedLaptop({})",
  ),
  anchored(
    "test-other-value",
    SAVING_TEST,
    /\{ reviewGuidesEnabled: true \}\),(\s+)upgradedLaptop\(\{ reviewGuidesEnabled: true \}\)/,
    "{ reviewGuidesEnabled: false }),$1upgradedLaptop({ reviewGuidesEnabled: false })",
    2,
  ),
  // Usage is drawn in the panel this test renders, for a thread that has none.
  anchored(
    "test-panel-usage",
    PANEL_TEST,
    "usage={{} as never}",
    "usage={{ providerInstanceId: null, providers: [], sources: [] } as never}",
  ),
];
