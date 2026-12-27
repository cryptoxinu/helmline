import { planSteps } from "../planSteps.ts";
const solo =
  /\b(?:solo|build directly|(?:no|without|avoid|never|do not|don['’]t|not) (?:(?:any|a|the|parallel|other|additional|multiple|use|using|launch|launching|spawn|spawning) )*(?:crew|team|sub-?agents?|agents?|delegat(?:e|ion|ing)|orchestrat(?:e|ion|ing)))\b/i;
export const wantsSolo = (text: string) => solo.test(text.replace(/\s+/g, " "));
const team = /\b(?:orchestrate|parallel agents?|sub-?agents?|use a crew|independent audits?)\b/i;
export function autoRequest(text: string): boolean {
  const request = text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^(?:(?:yeah|yes|ok(?:ay)?)[,.]? )?(?:let['’]s )?(?:go ahead and )?/i, "");
  if (
    wantsSolo(request) ||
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
  if (wantsSolo(note)) return false;
  if (team.test(note)) return true;
  if (selected !== null) return selected >= 4;
  return (
    planSteps(markdown).length >= 4 ||
    (markdown.match(/^#{2,4} (?:phase|milestone|stage) \d+/gim)?.length ?? 0) >= 2
  );
}
export const ORDER = "Orchestrate this plan with agents.";
