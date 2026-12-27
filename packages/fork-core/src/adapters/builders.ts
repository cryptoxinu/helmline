// Who builds a plan: the models by account, and how hard the chosen one thinks.
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import {
  getDescriptorStringValue,
  isReasoningSelect,
  selectableProviderOptionChoices,
} from "@t3tools/client-runtime/model-traits";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import { threadSupportsProviderHandoff } from "@t3tools/client-runtime/state/thread-workflows";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerConfig, ServerProvider, ServerProviderModel } from "@t3tools/contracts/server";
import { resolveReportedProviderEnabled } from "@t3tools/contracts/settings";
import { getProviderOptionDescriptors } from "@t3tools/shared/model";
import { exhaustedUsageWindow } from "@t3tools/shared/usageLimits";

import { modelName } from "../models.ts";
import { type Builder, usualBuilder } from "../planBuild.ts";
import { plannerIn, providerOf } from "./plan.ts";

export interface Effort {
  /** The provider's name for the setting. */
  readonly option: string;
  readonly levels: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly chosen: string;
  /** What it is when nobody chose: the planner's own, or the model's default. */
  readonly usual: string;
}

export interface ModelBuilder extends Builder {
  readonly selection: ModelSelection;
  readonly account: string;
  /** Null for a model without that choice. */
  readonly effort: Effort | null;
}

const keyOf = ({ instanceId, model }: ModelSelection) => `${instanceId} ${model}`;

/** Without any setting, so with the model's own defaults. */
const bare = ({ instanceId, model }: ModelSelection): ModelSelection => ({ instanceId, model });

/** An account can be turned off for one project, and the server would refuse the build there. */
function canRun(provider: ServerProvider, { config, projectId }: Known): boolean {
  const { enabled, installed, auth, availability } = provider;
  return (
    enabled &&
    installed &&
    auth.status !== "unauthenticated" &&
    availability !== "unavailable" &&
    (!config || resolveReportedProviderEnabled(config.settings, projectId, provider))
  );
}

function effortOf(
  model: ServerProviderModel | undefined,
  selection: ModelSelection,
): Omit<Effort, "usual"> | null {
  const caps = model?.capabilities;
  if (!caps) return null;
  const setting = getProviderOptionDescriptors({ caps, selections: selection.options }).find(
    isReasoningSelect,
  );
  const chosen = getDescriptorStringValue(setting ?? null, selection);
  if (setting === undefined || chosen === null) return null;
  const levels = selectableProviderOptionChoices(setting).map(({ id, label }) => ({ id, label }));
  return levels.length < 2 ? null : { option: setting.id, levels, chosen };
}

const labelOf = ({ levels }: Pick<Effort, "levels">, level: string) =>
  levels.find(({ id }) => id === level)?.label ?? level;

interface Known {
  readonly config: ServerConfig | null | undefined;
  /** Null for one that has not been sent yet. */
  readonly thread: ThreadStructure | null;
  readonly projectId: ProjectId | null;
  readonly now: number;
}

/** A chosen model as a builder; one that is gone keeps its id as its name and is not ready. */
export function builderOf(
  input: Known & {
    readonly selection: ModelSelection;
    /** The model with the effort it has when nobody chooses one. */
    readonly usual?: ModelSelection;
  },
): ModelBuilder {
  const { selection, config, thread, now } = input;
  const provider = providerOf(config, selection.instanceId);
  const model = provider?.models.find(({ slug }) => slug === selection.model);
  const isSameAccount = thread?.thread.modelSelection.instanceId === selection.instanceId;
  const effort = effortOf(model, selection);
  const usual = effortOf(model, input.usual ?? bare(selection))?.chosen;
  return {
    key: keyOf(selection),
    selection,
    label: model?.shortName ?? modelName(model?.name ?? selection.model),
    account: provider === undefined ? "" : resolveProviderInstanceDisplayName(provider),
    ready:
      provider !== undefined &&
      canRun(provider, input) &&
      model !== undefined &&
      exhaustedUsageWindow(provider, now, selection.model) === undefined &&
      (thread === null || isSameAccount || threadSupportsProviderHandoff(thread)),
    effort: effort && { ...effort, usual: usual ?? effort.chosen },
    asked: effort === null || effort.chosen === usual ? null : labelOf(effort, effort.chosen),
  };
}

export interface BuilderGroup {
  readonly account: string;
  readonly builders: ReadonlyArray<ModelBuilder>;
}

/** Every model that can build now, by account, without old and hidden ones. */
export function builderGroups(known: Known): ReadonlyArray<BuilderGroup> {
  const { config } = known;
  return (config?.providers ?? []).flatMap((provider): ReadonlyArray<BuilderGroup> => {
    const { instanceId, models } = provider;
    const hidden = config?.settings.providerModelPreferences?.[instanceId]?.hiddenModels ?? [];
    const builders = models
      .filter(({ slug, isLegacy }) => isLegacy !== true && !hidden.includes(slug))
      .map(({ slug }) => builderOf({ ...known, selection: { instanceId, model: slug } }))
      .filter(({ ready }) => ready);
    const account = resolveProviderInstanceDisplayName(provider);
    return builders.length === 0 ? [] : [{ account, builders }];
  });
}

/** The remembered model. The one that planned keeps its other settings, and gets the chosen effort. */
function rememberedIn(known: Known, saved: ModelSelection, planner: ModelBuilder): ModelBuilder {
  if (keyOf(saved) !== planner.key) return builderOf({ ...known, selection: saved });
  const option = planner.effort?.option;
  const chosen = saved.options?.filter(({ id }) => id === option) ?? [];
  if (chosen.length === 0) return planner;
  const others = planner.selection.options?.filter(({ id }) => id !== option) ?? [];
  const selection = { ...bare(saved), options: [...others, ...chosen] };
  return builderOf({ ...known, selection, usual: planner.selection });
}

export interface Builders {
  readonly planner: ModelBuilder;
  /** What one tap on Build takes. */
  readonly usual: ModelBuilder;
  readonly groups: ReadonlyArray<BuilderGroup>;
  /** The Mac is too old to turn Plan off and save the access together with a build, so nothing is built. */
  readonly needsUpdate: boolean;
}

export function buildersIn(input: {
  readonly config: ServerConfig;
  readonly thread: ThreadStructure;
  /** The choice made on this device, which holds before the server has it. */
  readonly picked: ModelSelection | null;
  readonly now: number;
}): Builders {
  const known: Known = { ...input, projectId: input.thread.thread.projectId };
  const selection = plannerIn(input.thread);
  const planner = builderOf({ ...known, selection, usual: selection });
  const saved = input.picked ?? input.config.settings.planBuilder;
  const usual = usualBuilder(saved && rememberedIn(known, saved, planner), planner);
  const needsUpdate = input.config.environment.capabilities.planBuild !== true;
  return { planner, usual, groups: builderGroups(known), needsUpdate };
}

/** What to remember for a tap on an effort. Its usual one is not a choice, so it may change later. */
export function pickedEffort({ usual }: Builders, level: string): ModelSelection {
  const { selection, effort } = usual;
  if (effort === null || level === effort.usual) return bare(selection);
  return { ...bare(selection), options: [{ id: effort.option, value: level }] };
}

/** What to remember for a tap on a model. The one that builds already keeps its effort. */
export function pickedModel(builders: Builders, picked: ModelBuilder): ModelSelection {
  const { key, effort } = builders.usual;
  return picked.key === key && effort !== null
    ? pickedEffort(builders, effort.chosen)
    : bare(picked.selection);
}

/** The chosen effort in words. */
export const effortWords = ({ effort }: ModelBuilder): string | null =>
  effort && labelOf(effort, effort.chosen);
