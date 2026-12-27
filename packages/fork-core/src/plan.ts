// Plan first, build later: what the Plan button, the bar above the message box and a plan's footnote say.

import { planSteps, type Step } from "./planSteps.ts";

export type Mode = "plan" | "default";

/** For a message: Plan stays on for it however late it arrives, and no message turns Plan off. */
export const keepsPlanning = (mode: Mode): { readonly interactionMode?: "plan" } =>
  mode === "plan" ? { interactionMode: "plan" } : {};

export interface Plan {
  readonly id: string;
  readonly markdown: string;
  /** "draft" is still being written, or was cut off by a stop. */
  readonly status: "draft" | "active" | "completed" | "superseded";
  /** The turn that wrote it. */
  readonly turn: string | null;
  /** The steps that were built on their own, as the server keeps them. */
  readonly built: ReadonlyArray<string>;
}

export interface PlanVersion extends Plan {
  /** 1 for the first plan of the thread; 0 for one that was never finished. */
  readonly number: number;
}

/** The turn that builds a plan. */
export interface Building {
  readonly orchestrated?: boolean;
  readonly workers?: string;
  /** The version, or null when the plan is in another thread. */
  readonly number: number | null;
  /** The agent's own task list; null before it wrote one. */
  readonly progress: {
    readonly done: number;
    readonly total: number;
    /** The step at work. */
    readonly step: string | null;
  } | null;
}

/** What became of the newest plan. */
export interface PlanWork {
  readonly building: Building | null;
  /** The steps that were built on their own. */
  readonly built: ReadonlyArray<string>;
  /** The last turn was for some of its steps, so the rest is what comes next. */
  readonly inParts: boolean;
  /** All of it was built, also when the server does not call it so. */
  readonly isBuilt: boolean;
  /** Its building was stopped or failed. */
  readonly stopped: boolean;
}

export const NO_WORK: PlanWork = {
  building: null,
  built: [],
  inParts: false,
  isBuilt: false,
  stopped: false,
};

export interface PlanFacts {
  readonly mode: Mode;
  /** The chosen agent can plan. */
  readonly canPlan: boolean;
  readonly working: boolean;
  /** The person's own messages that still wait for their turn. */
  readonly waiting: number;
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly work: PlanWork;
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
  let finished = 0;
  return [...plans]
    .sort((left, right) => (place.get(left.id) ?? -1) - (place.get(right.id) ?? -1))
    .map((plan) => ({ ...plan, number: plan.status === "draft" ? 0 : ++finished }));
}

/**
 * The newest finished plan. When it counts as replaced, what replaced it was taken back or never
 * finished, so it is the plan again.
 */
export const currentPlan = (versions: ReadonlyArray<PlanVersion>): PlanVersion | null =>
  versions.findLast(({ status }) => status !== "draft") ?? null;

const isOpen = (plan: PlanVersion, work: PlanWork): boolean =>
  plan.status !== "completed" && !work.isBuilt;

export interface Parts {
  readonly total: number;
  /** The steps that are built. */
  readonly done: ReadonlyArray<string>;
  /** The steps that are still to build. */
  readonly rest: ReadonlyArray<Step>;
}

/** How a plan stands that is built in parts; null for one of which nothing or everything is built. */
export function partsOf(plan: PlanVersion, built: ReadonlyArray<string>): Parts | null {
  const steps = planSteps(plan.markdown);
  const rest = steps.filter(({ id }) => !built.includes(id));
  const done = steps.filter((step) => !rest.includes(step)).map(({ id }) => id);
  return rest.length === 0 || rest.length === steps.length
    ? null
    : { total: steps.length, done, rest };
}

export interface VersionState {
  readonly plan: PlanVersion;
  /** Of how many finished versions. */
  readonly count: number;
  readonly state: string;
  /** What it is compared with. */
  readonly older: PlanVersion | null;
  readonly parts: Parts | null;
}

function stateOf(plan: PlanVersion, isCurrent: boolean, work: PlanWork): string {
  if (work.building?.number === plan.number) return "Building";
  if (!isCurrent) return plan.status === "completed" ? "Built" : "Replaced";
  if (!isOpen(plan, work)) return work.stopped ? "Building stopped" : "Built";
  const parts = partsOf(plan, work.built);
  return parts === null ? "Ready" : `${parts.done.length} of ${parts.total} steps built`;
}

/** What is said below a plan in the conversation; null while it is being written. */
export function versionState(
  versions: ReadonlyArray<PlanVersion>,
  id: string,
  work: PlanWork,
): VersionState | null {
  const finished = versions.filter(({ status }) => status !== "draft");
  const place = finished.findIndex((version) => version.id === id);
  const plan = finished[place];
  if (plan === undefined) return null;
  const isCurrent = plan === currentPlan(versions);
  return {
    plan,
    count: finished.length,
    state: stateOf(plan, isCurrent, work),
    older: finished[place - 1] ?? null,
    parts: isCurrent ? partsOf(plan, work.built) : null,
  };
}

export type Bar =
  | ({ readonly kind: "building" } & Building)
  | {
      readonly kind: "ready";
      readonly plan: PlanVersion;
      readonly parts: Parts | null;
      /** An answer changes the plan; with Plan off it would build. */
      readonly canReply: boolean;
    }
  | { readonly kind: "waiting"; readonly plan: PlanVersion; readonly count: number }
  /** Plan is on for an agent that would build at once. */
  | { readonly kind: "cannotPlan" };

/** What stands above the message box, or nothing. */
export function planBar(facts: PlanFacts): Bar | null {
  const { working, waiting, work } = facts;
  if (working) return work.building === null ? null : { kind: "building", ...work.building };
  const plan = currentPlan(facts.versions);
  const isOn = facts.mode === "plan";
  if (plan !== null && isOpen(plan, work) && (isOn || work.inParts))
    return waiting > 0
      ? { kind: "waiting", plan, count: waiting }
      : { kind: "ready", plan, parts: partsOf(plan, work.built), canReply: isOn };
  return isOn && !facts.canPlan ? { kind: "cannotPlan" } : null;
}

/** What the bar of a ready plan says about it. */
export function readyWords({ parts, canReply }: Extract<Bar, { kind: "ready" }>): string {
  if (parts !== null) return `${parts.done.length} of ${parts.total} steps built`;
  return canReply ? "Reply to change it" : "Building stopped";
}

/** How far a building is, and what is done now. */
export function progressWords(progress: Building["progress"]): string | null {
  if (progress === null) return null;
  const counted = `${progress.done} of ${progress.total} steps done`;
  return progress.step === null ? counted : `${counted} · Now: ${progress.step}`;
}

export function buildingDetail(bar: Building) {
  return [bar.workers, progressWords(bar.progress)].filter(Boolean).join(" · ");
}

const HINTS = {
  wide: ["Say what to change in the plan", "Describe what you want, and get a plan first"],
  narrow: ["Ask for changes", "What to plan?"],
} as const;

/** What the empty message box asks for, or null for the usual words. */
export function planHint(facts: PlanFacts, room: keyof typeof HINTS): string | null {
  if (facts.mode !== "plan" || facts.working || !facts.canPlan) return null;
  const [change, first] = HINTS[room];
  return planBar(facts)?.kind === "ready" ? change : first;
}
