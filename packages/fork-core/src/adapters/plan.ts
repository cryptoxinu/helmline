// Planning in upstream's words: a thread's plans, who can build, and the commands of one Build.
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import { threadSupportsProviderHandoff } from "@t3tools/client-runtime/state/thread-workflows";
import {
  type ModelSelection,
  PlanId,
  type ServerConfig,
  type ServerProvider,
  type ThreadId,
} from "@t3tools/contracts";
import { proposedPlanTitle } from "@t3tools/shared/proposedPlanText";
import { exhaustedUsageWindow } from "@t3tools/shared/usageLimits";

import { modelName } from "../models.ts";
import {
  type Builder,
  type BuildExtras,
  type Building,
  buildOrder,
  type BuildWith,
  type Mode,
  type Plan,
  type PlanFacts,
  type PlanVersion,
  planVersions,
} from "../plan.ts";

const AT_WORK: ReadonlySet<string> = new Set(["preparing", "starting", "running", "waiting"]);

export const isAtWork = ({ runs }: ThreadStructure): boolean =>
  runs.some(({ status }) => AT_WORK.has(status));

const providerOf = (config: ServerConfig | null | undefined, id: ModelSelection["instanceId"]) =>
  config?.providers.find(({ instanceId }) => instanceId === id);

export function versionsIn(thread: ThreadStructure): ReadonlyArray<PlanVersion> {
  const items = thread.turnItems.filter((item) => item.type === "proposed_plan");
  // What the server clips from an old plan is still in the conversation.
  const texts = new Map<string, string>(items.map((item) => [item.planId, item.markdown]));
  const plans = thread.plans.flatMap((plan): ReadonlyArray<Plan> =>
    plan.kind === "proposed_plan"
      ? [{ id: plan.id, status: plan.status, markdown: texts.get(plan.id) ?? plan.markdown }]
      : [],
  );
  return planVersions(
    plans,
    items.map(({ planId }) => planId),
  );
}

/** The turn at work that was started by a Build, with the agent's own task list. */
export function buildingIn(
  thread: ThreadStructure,
  versions: ReadonlyArray<PlanVersion>,
): Building | null {
  const run = thread.runs.findLast(({ status }) => AT_WORK.has(status));
  if (run?.sourcePlanRef === undefined) return null;
  const { planId } = run.sourcePlanRef;
  // A list that was begun while planning belongs to that turn, and names the one that updates it.
  const list = thread.plans.findLast(
    (plan) =>
      plan.kind === "todo_list" &&
      plan.status !== "superseded" &&
      (plan.reportedByRunId ?? plan.runId) === run.id,
  );
  const steps = list?.kind === "todo_list" ? list.steps : [];
  const done = steps.filter(({ status }) => status === "completed").length;
  return {
    number: versions.find(({ id }) => id === planId)?.number ?? null,
    progress: steps.length === 0 ? null : { done, total: steps.length },
  };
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
    building: thread === null ? null : buildingIn(thread, versions),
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

export interface BuildCommands {
  /** Each says whether it reached the Mac and was taken. */
  readonly setMode: (mode: Mode) => Promise<boolean>;
  readonly create: (thread: {
    readonly threadId: ThreadId;
    readonly title: string;
    readonly modelSelection: ModelSelection;
  }) => Promise<boolean>;
  readonly start: (turn: {
    readonly threadId: ThreadId;
    readonly text: string;
    readonly modelSelection: ModelSelection;
    readonly freshContext: boolean;
    readonly sourceProposedPlan?: { readonly threadId: ThreadId; readonly planId: PlanId };
  }) => Promise<boolean>;
}

/**
 * One Build. In the same thread Plan goes off first, because a turn takes the mode it finds; it
 * comes back when the turn does not start. In a new thread nothing changes here until it works.
 * @returns the thread that builds, or null when nothing was started
 */
export async function runBuild(input: {
  readonly threadId: ThreadId;
  readonly newThreadId: ThreadId;
  readonly plan: PlanVersion;
  readonly choice: BuildWith<ModelBuilder>;
  readonly extras: BuildExtras;
  readonly commands: BuildCommands;
}): Promise<ThreadId | null> {
  const { threadId, newThreadId, plan, choice, extras, commands } = input;
  const { selection: modelSelection } = choice.builder;
  const order = buildOrder(plan, {
    knowsTheTalk: !choice.newThread && !choice.startClean,
    ...extras,
  });
  const target = choice.newThread ? newThreadId : threadId;
  const start = () =>
    commands.start({
      threadId: target,
      text: order.text,
      modelSelection,
      freshContext: choice.startClean,
      ...(order.reference
        ? { sourceProposedPlan: { threadId, planId: PlanId.make(plan.id) } }
        : {}),
    });
  if (choice.newThread) {
    const title = proposedPlanTitle(plan.markdown) ?? "Build the plan";
    if (!(await commands.create({ threadId: target, title, modelSelection }))) return null;
    if (!(await start())) return null;
    await commands.setMode("default");
    return target;
  }
  if (!(await commands.setMode("default"))) return null;
  if (await start()) return target;
  await commands.setMode("plan");
  return null;
}
