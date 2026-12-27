// A turn that the network cut off goes on by itself; see `apps/server/src/fork/connection`.
import { anchored } from "./identity-edits.mjs";

const root = "apps/server/src/orchestration-v2/";
const NOTE = root + "RestartBackgroundNote.ts";
const CONTINUE = root + "RestartContinuation.ts";
const ORCHESTRATOR = root + "Orchestrator.ts";
const CLAUDE = root + "Adapters/ClaudeAdapter.ts";
const after = (id, file, line, added) => anchored(id, file, line, line + added);

export const edits = [
  after(
    "connection-wait-import",
    NOTE,
    'import { subagentHoldsCompletion } from "@t3tools/provider-core/server/subagentProjection";\n',
    'import { lostConnection, waitToContinue } from "../fork/connection/adapters/runs.ts";\n',
  ),
  after(
    "connection-source-import",
    CONTINUE,
    'import * as ServerSettings from "../serverSettings.ts";\n',
    'import { lostConnection } from "../fork/connection/adapters/runs.ts";\n',
  ),
  after(
    "connection-accept-import",
    ORCHESTRATOR,
    'import * as ServerSettings from "../serverSettings.ts";\n',
    'import { lostConnection } from "../fork/connection/adapters/runs.ts";\n',
  ),
  after(
    "connection-claude-import",
    CLAUDE,
    'import { field, text } from "../unknownField.ts";\n',
    'import { CLAUDE_NEVER_CAME_UP } from "../../fork/connection/adapters/failure.ts";\n',
  ),
  // How long to wait, in place of upstream's answer that only a restart's own turn goes on.
  anchored(
    "connection-wait",
    NOTE,
    "  if (!continuationFailedBeforePrompt(run, projection.providerTurns)) return;\n",
    `  if (lostConnection(run, projection.turnItems)) {
    const reachedAgent = projection.providerTurns.some(
      (turn) => turn.runAttemptId === run.activeAttemptId && isDeliveredProviderTurn(turn),
    );
    return waitToContinue(run, { runs: projection.runs, reachedAgent });
  }
  if (!continuationFailedBeforePrompt(run, projection.providerTurns)) return;\n`,
  ),
  // Whether the turn may go on, asked when the wait is over and again when it is sent.
  anchored(
    "connection-source",
    CONTINUE,
    "      !continuationFailedBeforePrompt(source, projection.providerTurns)\n",
    `      !continuationFailedBeforePrompt(source, projection.providerTurns) &&
      !lostConnection(source, projection.turnItems)\n`,
  ),
  anchored(
    "connection-source-items",
    CONTINUE,
    'turnItemTypes: ["secret_request"] }',
    'turnItemTypes: ["secret_request", "error"] }',
  ),
  anchored(
    "connection-source-ended",
    CONTINUE,
    "      isRestartNoteSource(source, projection.providerTurns),\n",
    `      isRestartNoteSource(source, projection.providerTurns) ||
        lostConnection(source, projection.turnItems),\n`,
  ),
  anchored(
    "connection-summary",
    CONTINUE,
    "              : note.settled\n",
    `              : lostConnection(source, projection.turnItems)
                ? "The connection was lost, so Helmline continued this turn"
              : note.settled\n`,
  ),
  anchored(
    "connection-accept",
    ORCHESTRATOR,
    "          continuationFailedBeforePrompt(source, projection.providerTurns)\n",
    `          continuationFailedBeforePrompt(source, projection.providerTurns) ||
          lostConnection(source, projection.turnItems)\n`,
  ),
  anchored(
    "connection-accept-ended",
    ORCHESTRATOR,
    "          isRestartNoteSource(source, projection.providerTurns),\n",
    `          isRestartNoteSource(source, projection.providerTurns) ||
            lostConnection(source, projection.turnItems),\n`,
  ),
  // Every place that asks whether a failed turn still goes on; upstream asks it of its own only.
  anchored(
    "connection-schedule",
    ORCHESTRATOR,
    "        if (run.restartContinuationOfRunId !== undefined) {\n          // Before the parent",
    '        if (run.restartContinuationOfRunId !== undefined || run.status === "failed") {\n          // Before the parent',
  ),
  anchored(
    "connection-stop-all",
    ORCHESTRATOR,
    '          (run.status === "failed" && run.restartContinuationOfRunId !== undefined)) &&\n',
    '          run.status === "failed") &&\n',
  ),
  anchored(
    "connection-settle",
    ORCHESTRATOR,
    '      run.status === "failed" &&\n      run.restartContinuationOfRunId !== undefined &&\n',
    '      run.status === "failed" &&\n',
  ),
  anchored(
    "connection-stop-one",
    ORCHESTRATOR,
    '              : run.status === "failed" &&\n                run.restartContinuationOfRunId !== undefined &&\n',
    '              : run.status === "failed" &&\n',
  ),
  // A try that is not due yet holds nothing up; upstream's own could hold a new message for minutes.
  anchored(
    "connection-not-due",
    root + "EffectOutbox.ts",
    "                    ? sql`active.effect_type != 'provider-runtime.continue'`\n                    : sql`1 = 1`\n",
    `                    ? sql\`active.effect_type != 'provider-runtime.continue'\`
                    : availableBefore === undefined
                      ? sql\`active.effect_type != 'provider-runtime.continue'\`
                      : sql\`NOT (active.effect_type = 'provider-runtime.continue' AND active.available_at > \${availableBefore})\`\n`,
  ),
  // The wording we look for is written from our constant, so the two cannot drift apart.
  anchored(
    "connection-claude-wording",
    CLAUDE,
    '"Claude timed out while starting up. Retry the turn; if it keeps failing, check Claude and the server logs."',
    "`${CLAUDE_NEVER_CAME_UP}. Retry the turn; if it keeps failing, check Claude and the server logs.`",
  ),
];
