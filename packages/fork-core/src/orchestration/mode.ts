import { planSteps } from "../planSteps.ts";
const solo =
  /\b(?:solo|build directly|(?:no|without|avoid|don't use|do not use) (?:any )?(?:sub-?agents?|agents?|delegation|orchestration))\b/i;
const team = /\b(?:orchestrate|parallel agents?|sub-?agents?|use a crew|independent audits?)\b/i;
export function autoRequest(text: string): boolean {
  const request = text.trim().split("\n", 1)[0] ?? "";
  if (
    solo.test(text) ||
    request.includes("?") ||
    !/^(?:please )?(?:build|implement|fix|review|audit|orchestrate|use|run|refactor|migrate|create)\b/i.test(
      request,
    )
  )
    return false;
  return (
    team.test(request) ||
    /\b(?:build|implement|fix|refactor|migrate)\b.+\b(?:audit|audits|independent review)\b/i.test(
      request,
    )
  );
}
export function autoPlan(markdown: string, note: string, selected: number | null): boolean {
  if (solo.test(note)) return false;
  if (team.test(note)) return true;
  if (selected !== null) return selected >= 4;
  return (
    planSteps(markdown).length >= 4 ||
    (markdown.match(/^#{2,4} (?:phase|milestone|stage) \d+/gim)?.length ?? 0) >= 2
  );
}
export const ORDER = "Orchestrate this plan with agents.";
