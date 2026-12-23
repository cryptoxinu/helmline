// The signed-in accounts and their limits, from the state that upstream's Usage page reads.
import { useAtomValue } from "@effect/atom-react";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts";
import { collectLimitAccounts, planUsageWindows } from "@t3tools/shared/usageLimits";
import { useNowMinute } from "../../hooks/useNowMinute";
import { environmentPresentations } from "../../state/presentation";
import type { LimitedAccount } from "../limits/contract";

export function useLimitedAccounts(): ReadonlyArray<LimitedAccount> {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  return collectLimitAccounts(presentations).map(({ key, driver, displayName, limits }) => ({
    key,
    driver,
    name: displayName ?? PROVIDER_DISPLAY_NAMES[driver] ?? driver,
    windows: planUsageWindows(driver, limits.windows).map(({ label, usedPercent, resetsAt }) => ({
      label,
      usedPercent,
      resetsAt: resetsAt === undefined ? null : Date.parse(resetsAt),
    })),
  }));
}

/** Epoch milliseconds, new every minute. */
export const useMinute = () => Date.parse(`${useNowMinute()}:00Z`);
