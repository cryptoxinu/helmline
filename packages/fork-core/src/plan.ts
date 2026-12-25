// Plan first, build later: what the Plan button, the bar above the message box and Build do.

export type Mode = "plan" | "default";

export interface Plan {
  readonly id: string;
  readonly markdown: string;
  /** "draft" is still being written, or was cut off by a stop. */
  readonly status: "draft" | "active" | "completed" | "superseded";
}

export interface PlanVersion extends Plan {
  /** 1 for the first plan of the thread. */
  readonly number: number;
}

export interface PlanFacts {
  readonly mode: Mode;
  /** The chosen agent can plan. */
  readonly canPlan: boolean;
  readonly working: boolean;
  /** The person's own messages that still wait for their turn. */
  readonly waiting: number;
  readonly versions: ReadonlyArray<PlanVersion>;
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

/**
 * The plans of a thread in the order they were written.
 * @param writtenOrder ids as they stand in the conversation; a plan that is not there is older than what is loaded
 */
export function planVersions(
  plans: ReadonlyArray<Plan>,
  writtenOrder: ReadonlyArray<string>,
): ReadonlyArray<PlanVersion> {
  const place = new Map(writtenOrder.map((id, index) => [id, index]));
  return plans
    .filter(({ status }) => status !== "superseded")
    .sort((left, right) => (place.get(left.id) ?? -1) - (place.get(right.id) ?? -1))
    .map(({ id, markdown, status }, index) => ({ id, markdown, status, number: index + 1 }));
}

/** The newest finished plan. The server leaves older ones open too, so their status says little. */
export const currentPlan = (versions: ReadonlyArray<PlanVersion>): PlanVersion | null =>
  versions.findLast(({ status }) => status !== "draft") ?? null;

export type Bar =
  | { readonly kind: "ready"; readonly plan: PlanVersion }
  | { readonly kind: "waiting"; readonly plan: PlanVersion; readonly count: number };

/** What stands above the message box, or nothing. */
export function planBar(facts: PlanFacts): Bar | null {
  const plan = currentPlan(facts.versions);
  if (facts.mode !== "plan" || facts.working || plan?.status !== "active") return null;
  return facts.waiting > 0
    ? { kind: "waiting", plan, count: facts.waiting }
    : { kind: "ready", plan };
}

export interface BuildChoice {
  /** The builder reads the conversation that made the plan. */
  readonly knowsTheTalk: boolean;
  readonly note: string;
}

export interface BuildOrder {
  readonly text: string;
  /** Marks the plan as built. The server takes that once for each plan. */
  readonly reference: boolean;
}

// Upstream leaves messages that begin like this out of the list of earlier prompts.
const CARRIES_PLAN = "PLEASE IMPLEMENT THIS PLAN:";
const TASK_LIST =
  "Keep your task list to the plan's steps, in the plan's order and with its step names, and mark each one when it is done.";

/** The message that starts the building. */
export function buildOrder(plan: PlanVersion, choice: BuildChoice): BuildOrder {
  const note = choice.note.trim();
  const parts = [
    choice.knowsTheTalk
      ? `Build the plan above (version ${plan.number}). It is approved.`
      : `${CARRIES_PLAN}\n${plan.markdown.trim()}`,
    ...(note === "" ? [] : [`From me:\n${note}`]),
    TASK_LIST,
  ];
  return { text: parts.join("\n\n"), reference: plan.status === "active" };
}

export interface Builder {
  readonly key: string;
  readonly label: string;
  /** Signed in, with room left, and offered. */
  readonly ready: boolean;
  /** This thread can go on with it. */
  readonly fitsThread: boolean;
}

export interface BuildWith<B extends Builder> {
  readonly builder: B;
  readonly isPlanner: boolean;
  readonly startClean: boolean;
  readonly newThread: boolean;
}

/** How a builder builds: the planner goes on, another model starts clean with the plan alone. */
export function buildWith<B extends Builder>(input: {
  readonly builder: B;
  readonly planner: B;
  readonly newThread: boolean;
  /** The Mac can start a clean session inside a thread. */
  readonly canStartClean: boolean;
}): BuildWith<B> {
  const { builder, planner, canStartClean } = input;
  const isPlanner = builder.key === planner.key;
  const newThread = input.newThread || (!isPlanner && !(canStartClean && builder.fitsThread));
  return { builder, isPlanner, newThread, startClean: !isPlanner && !newThread };
}

/** The builder of one tap: the one chosen last time, or the planner while that one cannot. */
export const usualBuilder = <B extends Builder>(remembered: B | null, planner: B): B =>
  remembered?.ready === true ? remembered : planner;

/** What the button says; it is the whole decision. */
export function buildLabel(choice: BuildWith<Builder>): string {
  const who = choice.isPlanner ? "Build" : `Build with ${choice.builder.label}`;
  return choice.newThread ? `${who} in a new thread` : who;
}
