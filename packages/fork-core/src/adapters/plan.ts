// Planning in upstream's words: a thread's newest plan, and how far its building is.
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerConfig } from "@t3tools/contracts/server";

import type { Mode, Plan, PlanFacts } from "../plan.ts";

type Run = ThreadStructure["runs"][number];

const AT_WORK: ReadonlySet<string> = new Set(["preparing", "starting", "running", "waiting"]);

const isAtWork = ({ status }: Run): boolean => AT_WORK.has(status);

export const providerOf = (
  config: ServerConfig | null | undefined,
  id: ModelSelection["instanceId"],
) => config?.providers.find(({ instanceId }) => instanceId === id);

/** The newest finished plan that was not taken back. */
export function planIn({ plans, runs, turnItems }: ThreadStructure): Plan | null {
  const items = turnItems.filter((item) => item.type === "proposed_plan");
  const places = new Map(items.map(({ planId }, index) => [planId, index]));
  const takenBack = new Set(
    runs.filter(({ status }) => status === "rolled_back").map(({ id }) => id),
  );
  const [plan, before] = plans
    .filter((one) => one.kind === "proposed_plan")
    .filter(({ status, runId }) => status !== "draft" && (runId === null || !takenBack.has(runId)))
    // One that is not in the conversation is older than what is loaded.
    .sort((left, right) => (places.get(right.id) ?? -1) - (places.get(left.id) ?? -1));
  if (plan === undefined) return null;
  // What the server clips from an old plan is still in the conversation.
  const textOf = (one: typeof plan) =>
    items.find(({ planId }) => planId === one.id)?.markdown ?? one.markdown;
  return {
    id: plan.id,
    markdown: textOf(plan),
    turn: plan.runId,
    isSent: plan.status === "completed",
    before: before === undefined ? null : textOf(before),
  };
}

/** The turn that this one goes on with, after a stop, a limit or a restart. */
const resumed = (run: Run) =>
  run.manualContinuationOfRunId ??
  run.usageLimitContinuationOfRunId ??
  run.restartContinuationOfRunId;

/** How far the turn that builds a plan is, by the agent's own task list; null for any other turn. */
export function buildProgress({ plans, runs }: ThreadStructure): string | null {
  const now = runs.findLast(isAtWork);
  let first = now;
  for (let id = first && resumed(first); id !== undefined; id = first && resumed(first)) {
    const before = id;
    first = runs.find((run) => run.id === before);
  }
  if (now === undefined || first?.sourcePlanRef === undefined) return null;
  // A list that was begun while planning belongs to that turn, and names the one that updates it.
  const list = plans.findLast(
    (plan) =>
      plan.kind === "todo_list" &&
      plan.status !== "superseded" &&
      (plan.reportedByRunId ?? plan.runId) === now.id,
  );
  const steps = list?.kind === "todo_list" ? list.steps : [];
  if (steps.length === 0) return "At work";
  const done = steps.filter(({ status }) => status === "completed").length;
  const step = steps.find(({ status }) => status === "running")?.text;
  const counted = `${done} of ${steps.length} steps done`;
  return step === undefined ? counted : `${counted} · Now: ${step}`;
}

/** The model that planned. After a change of account, the one that has the thread now. */
export function plannerIn(thread: ThreadStructure): ModelSelection {
  const now = thread.thread.modelSelection;
  const plan = planIn(thread);
  const planned = thread.runs.find(({ id }) => id === plan?.turn)?.modelSelection;
  return planned === undefined || planned.model === now.model ? now : planned;
}

/** How many of the person's own messages wait for their turn; they go before a build. */
function waitingIn({ messages, runs }: ThreadStructure): number {
  const mine = new Set(
    messages.filter(({ createdBy }) => createdBy === "user").map(({ id }) => id),
  );
  return runs.filter((run) => run.status === "queued" && mine.has(run.userMessageId)).length;
}

export function planFactsOf(input: {
  readonly mode: Mode;
  /** The model that gets the next message. */
  readonly selection: ModelSelection | null;
  readonly config: ServerConfig | null | undefined;
  readonly thread: ThreadStructure | null;
  readonly mayAct: boolean;
  readonly connected: boolean;
}): PlanFacts {
  const { mode, selection, config, thread, mayAct, connected } = input;
  const provider = selection === null ? undefined : providerOf(config, selection.instanceId);
  // Only a planning thread is searched for its plan: a long conversation asks this at every change.
  const planning = mode === "plan" ? thread : null;
  return {
    mode,
    canPlan: provider?.showInteractionModeToggle !== false,
    working: thread !== null && thread.runs.some(isAtWork),
    waiting: planning === null ? 0 : waitingIn(planning),
    plan: planning === null ? null : planIn(planning),
    mayAct,
    connected,
  };
}
