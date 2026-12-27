import { brief } from "../brief.ts";
import { hasPlan } from "./journal.ts";

export function coordination(root: string, thread: string, text: string, resuming: boolean) {
  const resume =
    resuming ||
    /^(?:please )?(?:continue|resume|keep going|pause|reprioritize|plan status|show (?:the )?plan progress)\b/i.test(
      text.trim(),
    );
  if (!resume) return brief(text);
  try {
    return brief(text, hasPlan(root, thread));
  } catch {
    return "The orchestration checkpoint is unreadable. Tell the user and do not relaunch prior work.";
  }
}
