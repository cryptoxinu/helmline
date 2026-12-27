// Plan first, build later: what the Plan button and the bar above the message box say.

export type Mode = "plan" | "default";

/** For a message: Plan stays on for it however late it arrives, and no message turns Plan off. */
export const keepsPlanning = (mode: Mode): { readonly interactionMode?: "plan" } =>
  mode === "plan" ? { interactionMode: "plan" } : {};

export interface Plan {
  readonly id: string;
  readonly markdown: string;
  /** The turn that wrote it. */
  readonly turn: string | null;
  /** Build was tapped for it. */
  readonly isSent: boolean;
  /** What the version before it said, or null for the first. */
  readonly before: string | null;
}

export interface PlanFacts {
  readonly mode: Mode;
  /** The chosen agent can plan. */
  readonly canPlan: boolean;
  readonly working: boolean;
  /** The person's own messages that still wait for their turn. */
  readonly waiting: number;
  /** The newest finished one. */
  readonly plan: Plan | null;
  readonly mayAct: boolean;
  readonly connected: boolean;
}

export type Why = "working" | "cannotPlan" | "offline" | "readOnly";

function whyNot(facts: PlanFacts): Why | null {
  if (!facts.connected) return "offline";
  if (!facts.mayAct) return "readOnly";
  if (facts.working) return "working";
  return facts.canPlan ? null : "cannotPlan";
}

export function planButton(facts: PlanFacts): {
  readonly on: boolean;
  readonly enabled: boolean;
  readonly why: Why | null;
} {
  const why = whyNot(facts);
  const on = facts.mode === "plan";
  // Off is always possible, so that nobody is stuck with an agent that cannot plan.
  return { on, enabled: why === null || (why === "cannotPlan" && on), why };
}

export type Bar =
  | { readonly kind: "ready"; readonly plan: Plan; readonly waiting: number }
  /** Plan is on for an agent that would build at once. */
  | { readonly kind: "cannotPlan" };

/** What stands above the message box while Plan is on, or nothing. */
export function planBar({ mode, working, waiting, plan, canPlan }: PlanFacts): Bar | null {
  if (mode !== "plan" || working) return null;
  if (plan !== null && !plan.isSent) return { kind: "ready", plan, waiting };
  return canPlan ? null : { kind: "cannotPlan" };
}

/** What the bar of a ready plan says about it. The person's own messages go before a build. */
export function readyWords(
  waiting: number,
  builders: { readonly needsUpdate: boolean; readonly usual: { readonly ready: boolean } },
): string {
  if (builders.needsUpdate) return "Update Helmline on the Mac to build";
  if (waiting === 0)
    return builders.usual.ready ? "Reply to change it" : "Its model cannot build now";
  return waiting === 1
    ? "Your waiting message goes first"
    : `Your ${waiting} waiting messages go first`;
}
