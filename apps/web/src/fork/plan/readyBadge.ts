import { hasPlanReady, type Thread } from "@t3tools/fork-core/adapters/threads";

/** The badge of a sidebar row whose plan waits for the person, as "Input" is for a question. */
export const readyPlanBadge = (
  status: string,
  thread: Pick<Thread, "interactionMode" | "hasActionableProposedPlan">,
) =>
  status === "ready" && hasPlanReady(thread)
    ? {
        label: "Plan ready",
        icon: "done" as const,
        className: "text-indigo-600 dark:text-indigo-300",
      }
    : null;
