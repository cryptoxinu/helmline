// The signed-in accounts and their limits, from the state that upstream's Usage page reads.
import { useAtomValue } from "@effect/atom-react";
import { PROVIDER_DISPLAY_NAMES, type ServerProvider } from "@t3tools/contracts";
import {
  collectLimitAccounts,
  exhaustedUsageWindow,
  type LimitAccount,
} from "@t3tools/shared/usageLimits";
import { useNowMinute } from "../../hooks/useNowMinute";
import { environmentPresentations } from "../../state/presentation";
import type { LimitedAccount } from "../limits/contract";

/** The limits that stop the whole account, not one model or the extra spending beyond its plan. */
function accountWindows({ driver, limits }: LimitAccount) {
  const stopsAll = limits.windows.filter(({ id }) => {
    const windows = limits.windows.map((window) => ({
      ...window,
      usedPercent: window.id === id ? 100 : 0,
      resetsAt: undefined,
    }));
    const account: Partial<ServerProvider> = { driver, usageLimits: { ...limits, windows } };
    return exhaustedUsageWindow(account as ServerProvider, 0, null);
  });
  if (stopsAll.length > 0) return stopsAll;
  // Separate allowances for separate models: the account works while one of them does.
  const open = limits.windows.filter(({ usedPercent }) => usedPercent < 100);
  return open.length > 0 ? open : limits.windows;
}

export function useLimitedAccounts(): ReadonlyArray<LimitedAccount> {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  return collectLimitAccounts(presentations).map((account) => ({
    key: account.key,
    driver: account.driver,
    name: account.displayName ?? PROVIDER_DISPLAY_NAMES[account.driver] ?? account.driver,
    windows: accountWindows(account).map(({ label, usedPercent, resetsAt }) => ({
      label,
      usedPercent,
      resetsAt: resetsAt === undefined ? null : Date.parse(resetsAt),
    })),
  }));
}

/** Epoch milliseconds, new every minute. */
export const useMinute = () => Date.parse(`${useNowMinute()}:00Z`);
