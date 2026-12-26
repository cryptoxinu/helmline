// What agents are told beyond upstream's words. First "Use a crew", which works in any thread on the Mac and the phone.
// It uses upstream's own delegation, so each step shows up as a subagent.
import { anchored } from "./identity-edits.mjs";

// Codex cuts a section at 4,000 bytes. Every session pays for this text: keep it short.
export const CREW = `### Crew

Only when the user asks for a crew, or to plan, build and audit. A model the user names for a step wins.

1. **Plan.** The outcome, the files, and how each part will be checked, in a few lines. Show it with \\\`send_to_user\\\` and go on; wait only if asked to.
2. **Build.** Do the work yourself and run the checks.
3. **Audit.** One \\\`delegate_task\\\`, role review, to the strongest ready model of another company than yours. Give it the user's request in their words, the plan, the change as a commit or patch, and what the checks printed. Never your reasoning. Ask for numbered findings, each with the file, the line and how it goes wrong, and GO or NO-GO on the last line.
4. **Fix.** Check each finding first. Fix the real ones, each with a test that failed before, and say why you leave the others. Then a new audit with the earlier findings. Stop after three audits.
5. **Report.** Who audited, the last verdict, what was fixed, and what is still open.

If no other company's model is ready, audit with another model of yours and say so.`;

export const edits = [
  anchored(
    "crew-instructions",
    "packages/provider-core/src/server/orchestrationInstructions.ts",
    "  `### Visuals and preview\n",
    `  \`${CREW}\`,\n  \`### Visuals and preview\n`,
  ),
  // Agents sleep and look again although Claude Code wakes them. Each look reads the whole conversation once more.
  anchored(
    "wait-without-sleep",
    "apps/server/src/orchestration-v2/Adapters/ClaudeAdapter.ts",
    "If only the user can end it (sign-in), add \\`needsUserAction: true\\`.\n`",
    "If only the user can end it (sign-in), add \\`needsUserAction: true\\`. A background command wakes you the moment it ends, so never sleep to look at its output again. For anything else you wait on, such as a file or a port, run a loop with a time limit that ends when it is there, as a background command, and wait for that the same way.\n`",
  ),
];
