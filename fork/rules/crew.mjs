// What agents are told beyond upstream's words. First "Use a crew", which works in any thread on the Mac and the phone.
// It uses upstream's own delegation, so each step shows up as a subagent.
import { anchored } from "./identity-edits.mjs";

// Codex cuts a section at 4,000 bytes. Every session pays for this text: keep it short.
export const CREW = `### Crew

Only when the user asks for a crew, or to plan, build and audit. Show a short plan with \\\`send_to_user\\\` and go on. Build it yourself and run the checks. Then one \\\`delegate_task\\\`, role review, to the strongest ready model of another company (else another of yours, and say so), unless the user names one. Give it the user's words, the plan, the commit or patch and what the checks printed, never your reasoning. Ask for numbered findings and GO or NO-GO. Check each finding, fix the real ones, each with a test that failed before, and audit again with the earlier findings, three audits at most. Report who audited, the last verdict and what is still open.`;

export const DURABLE = `Subagents: \\\`delegate_task\\\` with a short \\\`title\\\`, also for your own provider and model. The user sees its task, progress and result, and it outlives a model switch. It starts without your history: put the goal, files, limits and expected report in \\\`task\\\`. Start independent ones together. \\\`spawn_agent\\\` only for a quick read-only lookup you wait for, or when the user names it. Separate checkout: \\\`isolation:"worktree"\\\`.`;

// An agent told its user to do a job on a signed-in site by hand, twice, while this browser could do it.
export const SITES = `- A job on a website, signed-in sites and "my browser" included: if you have \\\`preview_*\\\`, do it there. Never say you can't or list the clicks for the user. Open the page, have the user sign in once in that tab if it asks (the login stays), then click and type it through yourself and check the result. Ask first before paying, deleting or sending to others, unless they asked for exactly that.`;

export const edits = [
  anchored(
    "crew-instructions",
    "packages/provider-core/src/server/orchestrationInstructions.ts",
    "  `### Visuals and preview\n",
    `  \`${CREW}\`,\n  \`### Visuals and preview\n\n${SITES}`,
  ),
  // Codex encrypts what it tells its own children, so nobody can see their task.
  // A delegate is a thread of its own that shows its task, progress and result, and survives a change of account.
  anchored(
    "codex-durable-option",
    "packages/provider-core/src/server/orchestrationInstructions.ts",
    "  readonly widgetRouting?: boolean;\n}",
    "  readonly widgetRouting?: boolean;\n  readonly durableChildren?: boolean;\n}",
  ),
  anchored(
    "codex-durable-default",
    "packages/provider-core/src/server/orchestrationInstructions.ts",
    "{ themeRouting = false, widgetRouting = false }",
    "{ themeRouting = false, widgetRouting = false, durableChildren = false }",
  ),
  anchored(
    "codex-durable-text",
    "packages/provider-core/src/server/orchestrationInstructions.ts",
    "    nativeSubagents\n      ? `Subagents:",
    `    nativeSubagents && durableChildren
      ? \`${DURABLE}\`
      : nativeSubagents
      ? \`Subagents:`,
  ),
  anchored(
    "codex-durable-use",
    "apps/server/src/provider/CodexDeveloperInstructions.ts",
    "        themeRouting: true,",
    "        themeRouting: true,\n        durableChildren: true,",
  ),
  // Agents sleep and look again although Claude Code wakes them. Each look reads the whole conversation once more.
  anchored(
    "wait-without-sleep",
    "apps/server/src/orchestration-v2/Adapters/ClaudeAdapter.ts",
    "If only the user can end it (sign-in), add \\`needsUserAction: true\\`.\n`",
    "If only the user can end it (sign-in), add \\`needsUserAction: true\\`. A background command wakes you when it ends: never sleep to look again. To wait for a file or a port, run a loop with a time limit as a background command.\n`",
  ),
];
