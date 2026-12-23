// The signed-in accounts and their limits, as the Mac app holds them.
import { limitedAccounts } from "@t3tools/fork-core/adapters/accounts";
import type { LimitedAccount } from "@t3tools/fork-core/limits";
import { useAtomValue } from "@effect/atom-react";
import { useNowMinute } from "../../hooks/useNowMinute";
import { environmentPresentations } from "../../state/presentation";

export function useLimitedAccounts(): ReadonlyArray<LimitedAccount> {
  return limitedAccounts(useAtomValue(environmentPresentations.presentationsWithProvidersAtom));
}

/** Epoch milliseconds, new every minute. */
export const useMinute = () => Date.parse(`${useNowMinute()}:00Z`);
