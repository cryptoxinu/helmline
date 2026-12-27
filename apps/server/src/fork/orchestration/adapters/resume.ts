import { brief } from "./brief.ts";
import { planProgress } from "./journal.ts";

interface Turn {
  readonly providerThreadId: string | null;
  readonly modelSelection: { readonly model: string };
  readonly freshContext?: boolean | undefined;
  readonly status?: string;
}
interface Transition {
  readonly run: Turn;
  readonly previous: Turn | undefined;
  readonly pending: boolean;
}

function switched({ previous, run, pending }: Transition) {
  return (
    pending ||
    (previous !== undefined &&
      previous.status !== "rolled_back" &&
      !previous.freshContext &&
      ((previous.providerThreadId !== null &&
        run.providerThreadId !== null &&
        previous.providerThreadId !== run.providerThreadId) ||
        previous.modelSelection.model !== run.modelSelection.model))
  );
}

export function coordination(
  root: string,
  thread: string,
  text: string,
  resuming: boolean,
  turn?: Transition,
) {
  const resume =
    resuming ||
    (turn !== undefined && switched(turn)) ||
    /^(?:please )?(?:continue|resume|keep going|pause|reprioritize|plan status|show (?:the )?plan progress)\b/i.test(
      text.trim(),
    );
  if (!resume || turn?.run.freshContext) return brief(text);
  const instructions = brief(text, true);
  if (!instructions) return "";
  try {
    const progress = planProgress(root, thread);
    if (!progress) return brief(text);
    // Only server-derived counts enter the prompt. Retrieve free text through the scoped tool.
    const { revision, paused, verified, total, offsets } = progress;
    const workers = offsets.length
      ? " Check running claims at offsets " + offsets.join(", ") + "."
      : "";
    return [
      "Saved plan revision " +
        revision +
        (paused ? " (paused)" : "") +
        ", " +
        verified +
        "/" +
        total +
        " verified." +
        workers,
      "Read the latest revision first. A model switch does not authorize resuming work. Only continue tasks relevant to the current request.",
      instructions,
    ].join("\n");
  } catch {
    return "The orchestration checkpoint is unreadable. Tell the user and do not relaunch prior work.";
  }
}
