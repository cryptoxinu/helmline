// Building a plan: the message that starts it, who builds, and where.

import { autoPlan, ORDER } from "./orchestration/mode.ts";
import type { Parts, PlanVersion } from "./plan.ts";
import type { Step } from "./planSteps.ts";

export interface BuildExtras {
  readonly orchestrate?: boolean;
  readonly note: string;
  /** Null for the whole plan. */
  readonly part: Part | null;
}

export interface Part {
  readonly steps: ReadonlyArray<Step>;
  /** The steps that were built before. */
  readonly done: ReadonlyArray<string>;
  /** Nothing of the plan is left after these. */
  readonly isLast: boolean;
}

export const NO_EXTRAS: BuildExtras = { note: "", part: null };

/** What is built when nothing else was chosen: all of a plan, or the rest of it. */
export const restOf = (parts: Parts | null): Part | null =>
  parts === null ? null : { steps: parts.rest, done: parts.done, isLast: true };

/** The steps with these ids, as the plan has them now. */
export const chosenSteps = (steps: ReadonlyArray<Step>, ids: ReadonlySet<string>) =>
  steps.filter(({ id }) => ids.has(id));

/** Some of the steps that are still to build. */
export const partOf = (picked: ReadonlyArray<Step>, left: Part): Part => ({
  steps: picked,
  done: left.done,
  isLast: picked.length === left.steps.length,
});

export interface BuildChoice extends BuildExtras {
  /** The builder reads the conversation that made the plan. */
  readonly knowsTheTalk: boolean;
}

export interface BuildOrder {
  readonly text: string;
  /** Marks the plan as built, which the server takes once for each plan. Not for a part of it. */
  readonly reference: boolean;
}

// Upstream leaves messages that begin like this out of the list of earlier prompts.
const CARRIES_PLAN = "PLEASE IMPLEMENT THIS PLAN:";
const TASK_LIST =
  "Keep your task list to the plan's steps, in the plan's order and with its step names, and mark each one when it is done.";

const ONLY_THESE = "Build only these steps now, and leave the others as they are:";
const asItem = ({ id, title }: Step) => `- Step ${id}: ${title}`;

const NOTE = "From me:";
const LOOK_FIRST = "Look at what is there first, and leave what is already built.";
const doneWords = ({ done }: Part) =>
  done.length === 0 ? [] : [`Already built: ${done.map((id) => `Step ${id}`).join(", ")}.`];

const ABOVE = "Build the plan above. It is approved.";
const ASKED_STEP = /^- Step (.+?): /;

type PlanText = Pick<PlanVersion, "id" | "markdown">;

// The sentence below it marks the plan's end: a longer version may begin with the same words.
const carried = ({ markdown }: Pick<PlanText, "markdown">) =>
  `${CARRIES_PLAN}\n${markdown.trim()}\n\n${LOOK_FIRST}`;

/** The message that starts the building; `readOrder` knows it again. */
export function buildOrder(plan: PlanVersion, choice: BuildChoice): BuildOrder {
  const note = choice.note.trim();
  const { part } = choice;
  const parts = [
    choice.knowsTheTalk ? ABOVE : carried(plan),
    ...(part === null
      ? []
      : [`${ONLY_THESE}\n${part.steps.map(asItem).join("\n")}`, ...doneWords(part)]),
    ...(note === "" ? [] : [`${NOTE}\n${note}`]),
    ...((choice.orchestrate ?? autoPlan(plan.markdown, note, part?.steps.length ?? null))
      ? [ORDER]
      : choice.orchestrate === false
        ? ["Build directly. Do not delegate or launch subagents."]
        : []),
    TASK_LIST,
  ];
  const isWhole = part === null || part.isLast;
  return { text: parts.join("\n\n"), reference: plan.status === "active" && isWhole };
}

export interface ReadOrder {
  readonly orchestrated: boolean;
  /** Null for the whole plan. */
  readonly steps: ReadonlyArray<string> | null;
  /** Whether it is about this plan; one that carries no plan is about the newest at that time. */
  readonly isFor: (plan: PlanText, newest: PlanText | undefined) => boolean;
}

/** A message that started a building, or null for any other. */
export function readOrder(text: string): ReadOrder | null {
  const carries = text.startsWith(`${CARRIES_PLAN}\n`);
  if (!carries && !text.startsWith(`${ABOVE}\n\n`)) return null;
  const [ours = ""] = text.split(`\n\n${NOTE}\n`);
  const [, listed] = ours.split(`\n\n${ONLY_THESE}\n`);
  const lines = listed?.split("\n") ?? [];
  return {
    orchestrated: text.endsWith(ORDER + "\n\n" + TASK_LIST),
    steps: listed === undefined ? null : lines.flatMap((line) => ASKED_STEP.exec(line)?.[1] ?? []),
    isFor: (plan, newest) => (carries ? text.startsWith(carried(plan)) : plan.id === newest?.id),
  };
}

/** The turn that this one goes on with, after a stop, a limit or a restart. */
export const resumed = <Id>(run: {
  readonly manualContinuationOfRunId?: Id | undefined;
  readonly usageLimitContinuationOfRunId?: Id | undefined;
  readonly restartContinuationOfRunId?: Id | undefined;
}): Id | undefined =>
  run.manualContinuationOfRunId ??
  run.usageLimitContinuationOfRunId ??
  run.restartContinuationOfRunId;

export interface Builder {
  readonly key: string;
  readonly label: string;
  /** Signed in, with room left, and offered. */
  readonly ready: boolean;
  /** This thread can go on with it. */
  readonly fitsThread: boolean;
  /** The effort that was chosen for it, in words; null for its usual one. */
  readonly asked: string | null;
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
  const canStay = builder.fitsThread && (isPlanner || canStartClean);
  const newThread = input.newThread || !canStay;
  return { builder, isPlanner, newThread, startClean: !isPlanner && !newThread };
}

/** The builder of one tap: the one chosen last time, or the planner while that one cannot. */
export const usualBuilder = <B extends Builder>(remembered: B | null, planner: B): B =>
  // The planner itself has the effort it planned with, unless another one was chosen for building.
  remembered?.ready !== true || (remembered.key === planner.key && remembered.asked === null)
    ? planner
    : remembered;

/** What the button below the choice of steps says. */
export const stepsLabel = (count: number): string =>
  count === 0 ? "Choose a step" : count === 1 ? "Build 1 step" : `Build ${count} steps`;

/** What the button says; it is the whole decision. */
export function buildLabel(choice: BuildWith<Builder>, part: Part | null): string {
  const what = part?.isLast === true ? "Build the rest" : "Build";
  const { label, asked } = choice.builder;
  const who = choice.isPlanner ? what : `${what} with ${label}`;
  const how = asked === null ? who : `${who} (${asked})`;
  return choice.newThread ? `${how} in a new thread` : how;
}
