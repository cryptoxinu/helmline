// Planning in upstream's words: a thread's plans, who can build, and the commands of one Build.
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import { threadSupportsProviderHandoff } from "@t3tools/client-runtime/state/thread-workflows";
import { type ModelSelection, type ServerConfig, type ServerProvider } from "@t3tools/contracts";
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
import { type Builder, type ReadOrder, readOrder } from "../planBuild.ts";

type Run = ThreadStructure["runs"][number];

const AT_WORK: ReadonlySet<string> = new Set(["preparing", "starting", "running", "waiting"]);

export const isAtWork = ({ runs }: ThreadStructure): boolean =>
  runs.some(({ status }) => AT_WORK.has(status));

const providerOf = (config: ServerConfig | null | undefined, id: ModelSelection["instanceId"]) =>
  config?.providers.find(({ instanceId }) => instanceId === id);

export function versionsIn(thread: ThreadStructure): ReadonlyArray<PlanVersion> {
  const items = thread.turnItems.filter((item) => item.type === "proposed_plan");
  // What the server clips from an old plan is still in the conversation.
  const texts = new Map<string, string>(items.map((item) => [item.planId, item.markdown]));
  const takenBack = new Set(
    thread.runs.filter(({ status }) => status === "rolled_back").map(({ id }) => id),
  );
  const plans = thread.plans.flatMap((plan): ReadonlyArray<Plan> => {
    if (plan.kind !== "proposed_plan" || (plan.runId !== null && takenBack.has(plan.runId)))
      return [];
    const text = texts.get(plan.id);
    if (plan.status === "superseded" && text === undefined) return [];
    const { id, status, runId: turn } = plan;
    return [{ id, status, turn, markdown: text ?? plan.markdown }];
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

interface Order {
  readonly run: Run;
  readonly steps: ReadOrder["steps"];
  /** Null for a plan of another thread. */
  readonly plan: PlanVersion | null;
}

/** The turns that built a plan, by what their messages ask for. */
function ordersIn(
  thread: ThreadStructure,
  versions: ReadonlyArray<PlanVersion>,
): ReadonlyArray<Order> {
  const texts = new Map(thread.messages.map(({ id, text }) => [id, text]));
  const places = new Map<string, number>(thread.runs.map(({ id }, index) => [id, index]));
  return thread.runs.flatMap((run, index): ReadonlyArray<Order> => {
    if (run.status === "queued" || run.status === "rolled_back") return [];
    const order = readOrder(texts.get(run.userMessageId) ?? "");
    const source = run.sourcePlanRef;
    if (order === null && source === undefined) return [];
    const earlier = versions.filter(
      ({ turn }) => turn === null || (places.get(turn) ?? -1) < index,
    );
    const plan = source
      ? versions.find(({ id }) => id === source.planId)
      : earlier.findLast((version) => order?.isFor(version, earlier.at(-1)));
    return [{ run, steps: order?.steps ?? null, plan: plan ?? null }];
  });
}

const STOPPED: ReadonlySet<string> = new Set(["interrupted", "failed", "cancelled"]);

/** What is being built, and how far the newest plan is. */
export function workIn(thread: ThreadStructure, versions: ReadonlyArray<PlanVersion>): PlanWork {
  const orders = ordersIn(thread, versions);
  const atWork = orders.findLast(({ run }) => AT_WORK.has(run.status));
  const current = currentPlan(versions);
  const ofCurrent = orders.filter(({ plan }) => plan !== null && plan.id === current?.id);
  const last = ofCurrent.at(-1);
  if (atWork === undefined && last === undefined) return NO_WORK;
  const lastRun = thread.runs.findLast(({ status }) => status !== "queued");
  return {
    building: atWork
      ? { number: atWork.plan?.number ?? null, progress: progressOf(thread, atWork.run) }
      : null,
    built: ofCurrent.flatMap(({ run, steps }) =>
      run.status === "completed" && steps !== null ? steps : [],
    ),
    inParts: last !== undefined && last.steps !== null && last.run === lastRun,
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
  return thread.runs
    .slice(start + 1)
    .every(
      (run) =>
        run.status === "queued" ||
        (run.freshContext !== true && run.providerInstanceId === planning.providerInstanceId),
    );
}

/** The model that planned. After a change of account, the one that has the thread now. */
export function plannerIn(thread: ThreadStructure): ModelSelection {
  const now = thread.thread.modelSelection;
  const plan = currentPlan(versionsIn(thread));
  const planned = thread.runs.find(({ id }) => id === plan?.turn)?.modelSelection;
  return planned === undefined || planned.model === now.model ? now : planned;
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
  const mine = new Set(
    thread?.messages.filter(({ createdBy }) => createdBy === "user").map(({ id }) => id),
  );
  const runs = thread?.runs ?? [];
  const versions = thread === null ? [] : versionsIn(thread);
  return {
    mode,
    canPlan: provider?.showInteractionModeToggle !== false,
    working: thread !== null && isAtWork(thread),
    waiting: runs.filter((run) => run.status === "queued" && mine.has(run.userMessageId)).length,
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
