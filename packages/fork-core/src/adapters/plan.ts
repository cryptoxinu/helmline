// Planning in upstream's words: a thread's plans, who can build, and the commands of one Build.
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import { threadSupportsProviderHandoff } from "@t3tools/client-runtime/state/thread-workflows";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";
import type { ServerConfig, ServerProvider } from "@t3tools/contracts/server";
import { exhaustedUsageWindow } from "@t3tools/shared/usageLimits";

import { modelName } from "../models.ts";
import {
  type Building,
  currentPlan,
  type Mode,
  NO_WORK,
  type Plan,
  type PlanFacts,
  type PlanVersion,
  planVersions,
  type PlanWork,
} from "../plan.ts";
import { type Builder, type ReadOrder, readOrder, resumed } from "../planBuild.ts";
import { planSteps, type Step } from "../planSteps.ts";

type Run = ThreadStructure["runs"][number];

const AT_WORK: ReadonlySet<string> = new Set(["preparing", "starting", "running", "waiting"]);

export const isAtWork = ({ runs }: ThreadStructure): boolean =>
  runs.some(({ status }) => AT_WORK.has(status));

const providerOf = (config: ServerConfig | null | undefined, id: ModelSelection["instanceId"]) =>
  config?.providers.find(({ instanceId }) => instanceId === id);

/** A plan as it stands in the conversation. */
export type PlanRow = OrchestrationV2ProjectedTurnItem | undefined;

/** The thread and the plan of a card; null in a copy of that thread, where it is there to read. */
export const planPlaceOf = (row: PlanRow) =>
  row?.visibility === "local" && row.item.type === "proposed_plan"
    ? { threadId: row.item.threadId, planId: row.item.planId }
    : null;

export function versionsIn(thread: ThreadStructure): ReadonlyArray<PlanVersion> {
  const items = thread.turnItems.filter((item) => item.type === "proposed_plan");
  const written = new Map<string, (typeof items)[number]>(items.map((item) => [item.planId, item]));
  const takenBack = new Set(
    thread.runs.filter(({ status }) => status === "rolled_back").map(({ id }) => id),
  );
  const plans = thread.plans.flatMap((plan): ReadonlyArray<Plan> => {
    if (plan.kind !== "proposed_plan" || (plan.runId !== null && takenBack.has(plan.runId)))
      return [];
    const item = written.get(plan.id);
    if (plan.status === "superseded" && item === undefined) return [];
    // Some agents call a plan active from its first words on, and after a stop.
    // One that was built was whole, also when the agent put it away afterwards.
    const isWhole =
      item === undefined || item.status === "completed" || plan.status === "completed";
    return [
      {
        id: plan.id,
        status: isWhole ? plan.status : "draft",
        turn: plan.runId,
        built: (plan.builtParts ?? []).flatMap(({ runId, steps }) =>
          takenBack.has(runId) ? [] : steps,
        ),
        // What the server clips from an old plan is still in the conversation.
        markdown: item?.markdown ?? plan.markdown,
      },
    ];
  });
  return planVersions(
    plans,
    items.map(({ planId }) => planId),
  );
}

/** The agent's own task list for a turn. */
function progressOf(thread: ThreadStructure, run: Run): Building["progress"] {
  // A list that was begun while planning belongs to that turn, and names the one that updates it.
  const list = thread.plans.findLast(
    (plan) =>
      plan.kind === "todo_list" &&
      plan.status !== "superseded" &&
      (plan.reportedByRunId ?? plan.runId) === run.id,
  );
  const steps = list?.kind === "todo_list" ? list.steps : [];
  if (steps.length === 0) return null;
  const done = steps.filter(({ status }) => status === "completed").length;
  const step = steps.find(({ status }) => status === "running")?.text ?? null;
  return { done, total: steps.length, step };
}

interface Order extends Pick<ReadOrder, "steps"> {
  /** The last turn for it; a turn that was stopped may have been resumed. */
  readonly run: Run;
  /** Null for a plan of another thread. */
  readonly plan: PlanVersion | null;
}

/** What was asked to be built, by the messages of the turns. */
function ordersIn(
  thread: ThreadStructure,
  versions: ReadonlyArray<PlanVersion>,
): ReadonlyArray<Order> {
  const texts = new Map(thread.messages.map(({ id, text }) => [id, text]));
  const places = new Map<string, number>(thread.runs.map(({ id }, index) => [id, index]));
  const orders = new Map<string, Order>();
  thread.runs.forEach((run, index) => {
    if (run.status === "queued" || run.status === "rolled_back") return;
    const first = resumed(run);
    const goesOn = first === undefined ? undefined : orders.get(first);
    if (first !== undefined && goesOn !== undefined) {
      orders.delete(first);
      orders.set(run.id, { ...goesOn, run });
      return;
    }
    const order = readOrder(texts.get(run.userMessageId) ?? "");
    const source = run.sourcePlanRef;
    if (order === null && source === undefined) return;
    const earlier = versions.filter(
      ({ turn, status }) =>
        status !== "draft" && (turn === null || (places.get(turn) ?? -1) < index),
    );
    const plan = source
      ? versions.find(({ id }) => id === source.planId)
      : earlier.findLast((version) => order?.isFor(version, earlier.at(-1)));
    orders.set(run.id, { run, steps: order?.steps ?? null, plan: plan ?? null });
  });
  return [...orders.values()];
}

const STOPPED: ReadonlySet<string> = new Set(["interrupted", "failed", "cancelled"]);

/** What is being built, and how far the newest plan is. */
export function workIn(thread: ThreadStructure, versions: ReadonlyArray<PlanVersion>): PlanWork {
  const orders = ordersIn(thread, versions);
  const atWork = orders.findLast(({ run }) => AT_WORK.has(run.status));
  const current = currentPlan(versions);
  const ofCurrent = orders.filter(({ plan }) => plan !== null && plan.id === current?.id);
  const last = ofCurrent.at(-1);
  const finished = ofCurrent.filter(({ run }) => run.status === "completed");
  // The turns may no longer be loaded; what the server keeps with the plan always is.
  const built = new Set([
    ...(current?.built ?? []),
    ...finished.flatMap(({ steps }) => steps ?? []),
  ]);
  const isAll = (steps: ReadonlyArray<Step>) =>
    steps.length > 0 && steps.every(({ id }) => built.has(id));
  return {
    building: atWork
      ? { number: atWork.plan?.number ?? null, progress: progressOf(thread, atWork.run) }
      : null,
    built: [...built],
    inParts:
      last !== undefined &&
      last.steps !== null &&
      last.run === thread.runs.findLast(({ status }) => status !== "queued"),
    isBuilt:
      current !== null &&
      (finished.some(({ steps }) => steps === null) || isAll(planSteps(current.markdown))),
    stopped: last !== undefined && STOPPED.has(last.run.status),
  };
}

/** The agent still has this plan in its conversation, so it need not be sent again. */
export function remembersPlan(
  thread: ThreadStructure,
  versions: ReadonlyArray<PlanVersion>,
  plan: PlanVersion,
): boolean {
  const start = thread.runs.findIndex(({ id }) => id === plan.turn);
  const planning = thread.runs[start];
  if (planning === undefined || currentPlan(versions)?.id !== plan.id) return false;
  const since = thread.runs.slice(start);
  const turns = new Set<string | null>(since.map(({ id }) => id));
  const isShortened = thread.turnItems.some(
    ({ type, runId }) => type === "compaction" && (runId === null || turns.has(runId)),
  );
  // Without the plan's own place in the conversation, a summary after it may be missing too.
  const isLoaded = thread.turnItems.some(
    (item) => item.type === "proposed_plan" && item.planId === plan.id,
  );
  return (
    isLoaded &&
    !isShortened &&
    since.every(
      (run) =>
        run === planning ||
        run.status === "queued" ||
        (run.freshContext !== true && run.providerInstanceId === planning.providerInstanceId),
    )
  );
}

/** The model that planned. After a change of account, the one that has the thread now. */
export function plannerIn(thread: ThreadStructure): ModelSelection {
  const now = thread.thread.modelSelection;
  const plan = currentPlan(versionsIn(thread));
  const planned = thread.runs.find(({ id }) => id === plan?.turn)?.modelSelection;
  return planned === undefined || planned.model === now.model ? now : planned;
}

/** How many of the person's own messages wait for their turn; they go before a build. */
export function waitingIn({ messages, runs }: ThreadStructure): number {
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
  const versions = thread === null ? [] : versionsIn(thread);
  return {
    mode,
    canPlan: provider?.showInteractionModeToggle !== false,
    working: thread !== null && isAtWork(thread),
    waiting: thread === null ? 0 : waitingIn(thread),
    versions,
    work: thread === null ? NO_WORK : workIn(thread, versions),
    mayAct,
    connected,
  };
}

export interface ModelBuilder extends Builder {
  readonly selection: ModelSelection;
  readonly account: string;
}

const keyOf = ({ instanceId, model }: ModelSelection) => `${instanceId} ${model}`;

const canRun = ({ enabled, installed, auth, availability }: ServerProvider) =>
  enabled && installed && auth.status !== "unauthenticated" && availability !== "unavailable";

/** A chosen model as a builder; one that is gone keeps its id as its name and is not ready. */
export function builderOf(input: {
  readonly selection: ModelSelection;
  readonly config: ServerConfig | null | undefined;
  readonly thread: ThreadStructure | null;
  readonly now: number;
}): ModelBuilder {
  const { selection, config, thread, now } = input;
  const provider = providerOf(config, selection.instanceId);
  const model = provider?.models.find(({ slug }) => slug === selection.model);
  const isSameAccount = thread?.thread.modelSelection.instanceId === selection.instanceId;
  return {
    key: keyOf(selection),
    selection,
    label: model?.shortName ?? modelName(model?.name ?? selection.model),
    account: provider === undefined ? "" : resolveProviderInstanceDisplayName(provider),
    ready:
      provider !== undefined &&
      canRun(provider) &&
      model !== undefined &&
      exhaustedUsageWindow(provider, now, selection.model) === undefined,
    fitsThread: isSameAccount || threadSupportsProviderHandoff(thread),
  };
}

export interface BuilderGroup {
  readonly account: string;
  readonly builders: ReadonlyArray<ModelBuilder>;
}

/** Every model that can build now, by account, without old and hidden ones. */
export function builderGroups(input: {
  readonly config: ServerConfig | null | undefined;
  readonly thread: ThreadStructure | null;
  readonly now: number;
}): ReadonlyArray<BuilderGroup> {
  const { config, thread, now } = input;
  return (config?.providers ?? []).flatMap((provider): ReadonlyArray<BuilderGroup> => {
    const { instanceId, models } = provider;
    const hidden = config?.settings.providerModelPreferences?.[instanceId]?.hiddenModels ?? [];
    const builders = models
      .filter(({ slug, isLegacy }) => isLegacy !== true && !hidden.includes(slug))
      .map(({ slug }) => builderOf({ selection: { instanceId, model: slug }, config, thread, now }))
      .filter(({ ready }) => ready);
    const account = resolveProviderInstanceDisplayName(provider);
    return builders.length === 0 ? [] : [{ account, builders }];
  });
}
