// The signed-in accounts and their limits, out of the state that upstream's Usage page reads.
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  collectLimitAccounts,
  exhaustedUsageWindow,
  type LimitAccount,
} from "@t3tools/shared/usageLimits";

import type { LimitedAccount } from "../limits.ts";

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
  // Every one is used up: the limit that ends first lets the account work again.
  const account: Partial<ServerProvider> = { driver, usageLimits: limits };
  const blocker = exhaustedUsageWindow(account as ServerProvider, 0, null);
  return blocker === undefined ? open : [blocker, ...open];
}

export function limitedAccounts(
  presentations: Parameters<typeof collectLimitAccounts>[0],
): ReadonlyArray<LimitedAccount> {
  return collectLimitAccounts(presentations).map((account) => ({
    key: account.key,
    driver: account.driver,
    name: account.displayName ?? PROVIDER_DISPLAY_NAMES[account.driver] ?? account.driver,
    windows: accountWindows(account).map(({ label, kind, usedPercent, resetsAt }) => ({
      label,
      kind: kind === "session" || kind === "weekly" ? kind : "other",
      usedPercent,
      resetsAt: resetsAt === undefined ? null : Date.parse(resetsAt),
    })),
  }));
}
