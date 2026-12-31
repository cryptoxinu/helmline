// The signed-in accounts and their limits, out of the state that upstream's Usage page reads.
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  collectLimitAccounts,
  exhaustedUsageWindow,
  type LimitAccount,
} from "@t3tools/shared/usageLimits";

import type { LimitedAccount } from "../limits.ts";

type Windows = LimitAccount["limits"]["windows"];

/** Antigravity counts its own models apart from the other companies' it offers, by these ids. */
const OTHER_MODELS = "3p-";

/** The limits to show: of Antigravity's two allowances, the one for its own models. */
function shownWindows(account: LimitAccount): Windows {
  const { driver, limits } = account;
  const own = limits.windows.filter(({ id }) => !id.startsWith(OTHER_MODELS));
  const hasBoth = own.length > 0 && own.length < limits.windows.length;
  return driver === "antigravity" && hasBoth ? own : accountWindows(account);
}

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

type Presentations = Parameters<typeof collectLimitAccounts>[0];

/** The mark of an agent that was added by hand, which its kind alone does not tell. */
function iconUrlOf({ namedBy }: LimitAccount, presentations: Presentations): string | null {
  const providers = namedBy && presentations.get(namedBy.environmentId)?.serverConfig?.providers;
  return providers?.find(({ instanceId }) => instanceId === namedBy?.instanceId)?.iconUrl ?? null;
}

export function limitedAccounts(presentations: Presentations): ReadonlyArray<LimitedAccount> {
  return collectLimitAccounts(presentations).map((account) => ({
    key: account.key,
    driver: account.driver,
    name: account.displayName ?? PROVIDER_DISPLAY_NAMES[account.driver] ?? account.driver,
    iconUrl: iconUrlOf(account, presentations),
    windows: shownWindows(account).map(({ label, kind, usedPercent, resetsAt }) => ({
      label,
      kind: kind === "session" || kind === "weekly" ? kind : "other",
      usedPercent,
      resetsAt: resetsAt === undefined ? null : Date.parse(resetsAt),
    })),
  }));
}
