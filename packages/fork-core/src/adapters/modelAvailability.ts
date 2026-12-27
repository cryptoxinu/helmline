import { isProviderAvailable, type ServerProvider } from "@t3tools/contracts/server";
import { exhaustedUsageWindow } from "@t3tools/shared/usageLimits";
/** Whether a thread could run there, as far as the last look at the account tells. */
export const canRun = (provider: ServerProvider): boolean =>
  provider.enabled &&
  provider.installed &&
  provider.auth.status !== "unauthenticated" &&
  isProviderAvailable(provider);

export function windowsFor(provider: ServerProvider, model: string) {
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
