// Upstream's provider list as the accounts that autopilot chooses from.
import {
  isProviderAvailable,
  type ModelSelection,
  PROVIDER_DISPLAY_NAMES,
  type ProjectId,
  resolveProjectProviderInstanceEnabled,
  type ServerProvider,
  type ServerSettings,
} from "@t3tools/contracts";
import { exhaustedUsageWindow } from "@t3tools/shared/usageLimits";
import { MOVES_BETWEEN_ACCOUNTS } from "../capabilities/vendors.ts";
import type { Account } from "../contract.ts";

export const offers = ({ models }: ServerProvider, model: string): boolean =>
  models.some(({ slug, aliases }) => [slug, ...(aliases ?? [])].includes(model));

/** What the thread would run on `provider`: its own model if offered, else the usual one there. */
export function selectionOn(
  provider: ServerProvider,
  thread: ModelSelection,
  fallback: ModelSelection | null,
): ModelSelection | null {
  const { instanceId, models } = provider;
  if (offers(provider, thread.model)) return { ...thread, instanceId };
  if (fallback?.instanceId === instanceId) return fallback;
  const model = models.find(({ isDefault }) => isDefault) ?? models[0];
  return model ? { instanceId, model: model.slug } : null;
}

function windowsFor(provider: ServerProvider, model: string): Account["windows"] {
  const limits = provider.usageLimits;
  if (!limits) return [];
  // Upstream knows which limits stop a model, so it is asked about each as if that one were used up.
  const stopsModel = (id: string) => {
    const windows = limits.windows.map((window) => ({
      ...window,
      usedPercent: window.id === id ? 100 : 0,
      resetsAt: undefined,
    }));
    return exhaustedUsageWindow({ ...provider, usageLimits: { ...limits, windows } }, 0, model);
  };
  return limits.windows
    .filter(({ id }) => stopsModel(id))
    .map(({ usedPercent, resetsAt, windowDurationMins }) => ({
      usedPercent,
      resetsAt: resetsAt === undefined ? null : Date.parse(resetsAt),
      minutes: windowDurationMins ?? null,
    }));
}

export function toAccounts(input: {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly settings: ServerSettings;
  readonly projectId: ProjectId | null;
  readonly thread: ModelSelection;
}): ReadonlyArray<Account> {
  const { providers, settings, projectId, thread } = input;
  return providers.flatMap((provider) => {
    const { instanceId, driver, displayName, auth } = provider;
    const selection = selectionOn(provider, thread, settings.fallbackModelSelection);
    if (selection === null) return [];
    return {
      id: instanceId,
      label: displayName ?? PROVIDER_DISPLAY_NAMES[driver] ?? driver,
      vendor: driver,
      model: selection.model,
      ready:
        provider.enabled &&
        provider.installed &&
        auth.status !== "unauthenticated" &&
        isProviderAvailable(provider) &&
        resolveProjectProviderInstanceEnabled(settings, projectId, instanceId),
      // Another model would be a surprise that no message explains.
      takesFromSameVendor: MOVES_BETWEEN_ACCOUNTS.has(driver) && selection.model === thread.model,
      windows: windowsFor(provider, selection.model),
    };
  });
}
