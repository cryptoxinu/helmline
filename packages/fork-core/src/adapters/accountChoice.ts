// Upstream's provider list as the accounts that a thread can go on with.
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { type ServerProvider } from "@t3tools/contracts/server";
import {
  resolveProjectProviderInstanceEnabled,
  type ServerSettings,
} from "@t3tools/contracts/settings";
import type { Account } from "../accountChoice.ts";
import { canRun, windowsFor } from "./modelAvailability.ts";
import { MOVES_BETWEEN_ACCOUNTS } from "./vendors.ts";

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

export function toAccounts(input: {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly settings: ServerSettings;
  readonly projectId: ProjectId | null;
  readonly thread: ModelSelection;
}): ReadonlyArray<Account> {
  const { providers, settings, projectId, thread } = input;
  return providers.flatMap((provider) => {
    const { instanceId, driver, displayName } = provider;
    const selection = selectionOn(provider, thread, settings.fallbackModelSelection);
    if (selection === null) return [];
    return {
      id: instanceId,
      label: displayName ?? PROVIDER_DISPLAY_NAMES[driver] ?? driver,
      vendor: driver,
      model: selection.model,
      ready:
        canRun(provider) && resolveProjectProviderInstanceEnabled(settings, projectId, instanceId),
      // Another model would be a surprise that no message explains.
      takesFromSameVendor: offers(provider, thread.model),
      movesByItself: MOVES_BETWEEN_ACCOUNTS.has(driver),
      windows: windowsFor(provider, selection.model),
    };
  });
}
