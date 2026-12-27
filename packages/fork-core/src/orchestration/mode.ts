import { planSteps } from "../planSteps.ts";
const solo =
  /\b(?:solo|build directly|(?:no|without|avoid|never|do not|don['’]t|not) (?:(?:any|a|the|parallel|other|additional|multiple|use|using|launch|launching|spawn|spawning|spin up|spinning up|more|new|a bunch of) )*(?:crew|team|sub-?agents?|agents?|delegat(?:e|ion|ing)|orchestrat(?:e|ion|ing)))\b/i;
export const wantsSolo = (text: string) => solo.test(text.replace(/\s+/g, " "));
const delegate =
  /\b(?:with|use|using|launch|spawn|spin up|assign|delegate to) (?:a bunch of |a team of |a few |some |multiple |several |\d+ )?(?:parallel |orchestration )?(?:sub-?agents?|agents?)\b/i;
// A small, explicitly bounded fan-out needs no persistent coordinator by itself.
const smallTeam =
  /\b(?:spawn|use|launch|spin up|assign|delegate to|with) (?:[12]|one|two|an?) (?:sub-?agents?|agents?)\b/i;
const skipReview =
  /\b(?:skip|without|no|avoid|do not|don['’]t) (?:the |an? )?(?:independent |deep )?(?:audits?|reviews?)\b/i;
const team = /\b(?:orchestrate|parallel agents?|use a crew|independent audits?)\b/i;
export function autoRequest(text: string): boolean {
  const request = text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^(?:(?:yeah|yes|ok(?:ay)?)[,.]? )?(?:let['’]s )?(?:go ahead and )?/i, "");
  if (
    wantsSolo(request) ||
    request.includes("?") ||
    !/^(?:please )?(?:build|implement|fix|review|audit|orchestrate|use|run|refactor|migrate|create|spawn|launch|spin up|assign|delegate)\b/i.test(
      request,
    )
  )
    return false;
  return (
    (delegate.test(request) && !smallTeam.test(request)) ||
    (!skipReview.test(request) &&
      (team.test(request) ||
        /\b(?:build|implement|fix|refactor|migrate)\b.+\b(?:audit|audits|independent review)\b/i.test(
          request,
        )))
  );
}
export function autoPlan(markdown: string, note: string, selected: number | null): boolean {
  if (wantsSolo(note)) return false;
  if (delegate.test(note) || (!skipReview.test(note) && team.test(note))) return true;
  if (selected !== null) return selected >= 4;
  return (
    planSteps(markdown).length >= 4 ||
    (markdown.match(/^#{2,4} (?:phase|milestone|stage) \d+/gim)?.length ?? 0) >= 2
  );
}
export const ORDER = "Orchestrate this plan with agents.";
