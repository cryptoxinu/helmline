// What is switched on from the start here and is off, or hidden among experiments, upstream.
import { anchored } from "./identity-edits.mjs";

const SETTINGS = "packages/contracts/src/settings.ts";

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
];
