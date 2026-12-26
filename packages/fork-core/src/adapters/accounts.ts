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

/** Antigravity counts these groups of models apart; the ids of their limits start like this. */
const GROUPS = [
  { part: "Gemini", prefix: "gemini-" },
  { part: "Claude, GPT", prefix: "3p-" },
] as const;

/** One entry per allowance: work goes on with one group of models while the other is used up. */
function allowances(
  account: LimitAccount,
): ReadonlyArray<{ part: string | null; windows: Windows }> {
  const { driver, limits } = account;
  const groupOf = (id: string) => GROUPS.find(({ prefix }) => id.startsWith(prefix));
  const found = GROUPS.filter((group) => limits.windows.some(({ id }) => groupOf(id) === group));
  if (driver !== "antigravity" || found.length < 2)
    return [{ part: null, windows: accountWindows(account) }];
  return found.map((group) => ({
    part: group.part,
    // A limit of neither group stops both.
    windows: limits.windows.filter(({ id }) => (groupOf(id) ?? group) === group),
  }));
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

export function limitedAccounts(
  presentations: Parameters<typeof collectLimitAccounts>[0],
): ReadonlyArray<LimitedAccount> {
  return collectLimitAccounts(presentations).flatMap((account) =>
    allowances(account).map(({ part, windows }) => ({
      key: part === null ? account.key : `${account.key}:${part}`,
      driver: account.driver,
      name: account.displayName ?? PROVIDER_DISPLAY_NAMES[account.driver] ?? account.driver,
      part,
      windows: windows.map(({ label, kind, usedPercent, resetsAt }) => ({
        label,
        kind: kind === "session" || kind === "weekly" ? kind : "other",
        usedPercent,
        resetsAt: resetsAt === undefined ? null : Date.parse(resetsAt),
      })),
    })),
  );
}
