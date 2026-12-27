import { brief } from "./brief.ts";
import { planProgress } from "./journal.ts";
import { inform, informed, type Turn } from "./reader.ts";

interface Transition {
  readonly run: Turn;
  readonly runs: readonly Turn[];
  /** History is being handed over, so this session may have lost an earlier note. */
  readonly pending: boolean;
}
const command =
  /^(?:please )?(?:continue|resume|keep going|pause|reprioritize|plan status|show (?:the )?plan progress)\b/i;

function note(root: string, thread: string, text: string) {
  const instructions = brief(text, true);
  if (!instructions) return "";
  try {
    const progress = planProgress(root, thread);
    if (!progress) return brief(text);
    // Only server-derived counts enter the prompt. Retrieve free text through the scoped tool.
    const { revision, paused, verified, total, offsets } = progress;
    const state = paused ? " (paused)" : "";
    const workers = offsets.length ? ` Check running claims at offsets ${offsets.join(", ")}.` : "";
    return [
      `Saved plan revision ${revision}${state}, ${verified}/${total} verified.${workers}`,
      "Read the latest revision first. The saved plan does not authorize resuming work. Only continue tasks relevant to the current request.",
      instructions,
    ].join("\n");
  } catch {
    return "The orchestration checkpoint is unreadable. Tell the user and do not relaunch prior work.";
  }
}

export function coordination(
  root: string,
  thread: string,
  text: string,
  resuming: boolean,
  { run, runs, pending }: Transition,
) {
  const asked = resuming || command.test(text.trim());
  const owed = pending || !informed(root, thread, run, runs);
  // A fresh session starts without the plan unless the user asks for it, and stays that way.
  const unasked = !asked && (run.freshContext === true || !owed);
  const message = unasked ? brief(text) : note(root, thread, text);
  if (message || (run.freshContext && owed)) remember(root, thread, run);
  return message;
}

function remember(root: string, thread: string, run: Turn) {
  try {
    inform(root, thread, run);
  } catch {
    // The turn matters more than the record; the next turn repeats the note.
  }
}
