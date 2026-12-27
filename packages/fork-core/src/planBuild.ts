// Building a plan: the message that starts it, and who builds.

// The words T3 itself used. The Mac leaves messages that begin like this out of the list of earlier prompts.
const CARRIES_PLAN = "PLEASE IMPLEMENT THIS PLAN:";
const LOOK_FIRST = "Look at what is there first, and leave what is already built.";
/** The agent's own task list is the only count of how far a building is. */
const TASK_LIST =
  "Keep your task list to the plan's steps, in the plan's order and with its step names, and mark each one when it is done.";

/** The message that starts the building. */
export function buildOrder(markdown: string, note: string): string {
  const word = note.trim();
  return [
    `${CARRIES_PLAN}\n${markdown.trim()}`,
    LOOK_FIRST,
    TASK_LIST,
    // Last, since it may leave out a part of the plan.
    ...(word === "" ? [] : [`From me:\n${word}`]),
  ].join("\n\n");
}

export interface Builder {
  readonly key: string;
  readonly label: string;
  /** Signed in, with room left, and able to go on with this thread. */
  readonly ready: boolean;
  /** The effort that was chosen for it, in words; null for its usual one. */
  readonly asked: string | null;
}

/** The builder of one tap: the one chosen last time, or the planner while that one cannot. */
export const usualBuilder = <B extends Builder>(remembered: B | null, planner: B): B =>
  // The planner itself has the effort it planned with, unless another one was chosen for building.
  remembered?.ready !== true || (remembered.key === planner.key && remembered.asked === null)
    ? planner
    : remembered;

/** What the button says; it is the whole decision. */
export function buildLabel(builder: Builder, planner: Builder): string {
  const { key, label, asked } = builder;
  const who = key === planner.key ? "Build" : `Build with ${label}`;
  return asked === null ? who : `${who} (${asked})`;
}
