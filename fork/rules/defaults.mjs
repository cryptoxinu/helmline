// What is switched on from the start here and is off, or hidden among experiments, upstream.
import { anchored } from "./identity-edits.mjs";

const SETTINGS = "packages/contracts/src/settings.ts";

const SAVING_TEST = "apps/web/src/components/settings/scopedSettings.test.ts";

const PANEL_TEST = "apps/web/src/components/chat/ThreadDetailsPanel.browser.test.tsx";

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
  // Steps that run one after another across agents, with a person's approval in between.
  on("workflowsEnabled"),
  // A tour of a pull request, written only when someone asks for it.
  on("reviewGuidesEnabled"),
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
  // Usage is drawn in the panel this test renders, so its made-up server has to know about usage.
  anchored(
    "test-panel-usage",
    PANEL_TEST,
    /^( *)settings: \{\},\n/m,
    "$1settings: {},\n$1providers: [],\n$1usageLimitSources: [],\n",
  ),
];
