// The signed-in accounts and their limits, as the phone holds them.
import { useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { limitedAccounts } from "@t3tools/fork-core/adapters/accounts";
import type { LimitedAccount } from "@t3tools/fork-core/limits";

import { openSettings } from "../../features/settings/settings-navigation";
import { useRefreshLimits } from "../../features/usage/UsageLimitsSection";
import { useNowMinuteMs } from "../../lib/clock";
import { environmentPresentations } from "../../state/presentation";

export function useAccounts(): {
  readonly accounts: ReadonlyArray<LimitedAccount>;
  readonly now: number;
  readonly refreshing: boolean;
  readonly refresh: () => void;
} {
  const accounts = limitedAccounts(
    useAtomValue(environmentPresentations.presentationsWithProvidersAtom),
  );
  const { refreshing, refresh } = useRefreshLimits(null, true);
  return { accounts, now: useNowMinuteMs(), refreshing, refresh: () => void refresh() };
}

export function useAccountPages(): {
  readonly openSwitching: () => void;
  readonly openCosts: () => void;
} {
  const navigation = useNavigation();
  return {
    openSwitching: () => openSettings(navigation, "SettingsThreads"),
    openCosts: () => openSettings(navigation, "SettingsUsage"),
  };
}
