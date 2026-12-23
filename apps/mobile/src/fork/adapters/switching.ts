// What every connected Mac does when an account runs out: one answer for all of them.
import { useAtomValue } from "@effect/atom-react";

import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { environmentServerConfigsAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

export type SwitchKey = "switchAccountsAtLimit" | "switchProvidersAtLimit";

export function useSwitching(): {
  readonly isConnected: boolean;
  /** Null when the Macs disagree. */
  readonly valueOf: (key: SwitchKey) => boolean | null;
  readonly change: (key: SwitchKey, value: boolean) => void;
} {
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const configs = useAtomValue(environmentServerConfigsAtom);
  const update = useAtomCommand(serverEnvironment.updateSettings, "account switching");
  const macs = connected.flatMap((environmentId) => {
    const settings = configs.get(environmentId)?.settings;
    return settings === undefined ? [] : [{ environmentId, settings }];
  });
  return {
    isConnected: macs.length > 0,
    valueOf: (key) => {
      const [first, ...others] = macs.map(({ settings }) => settings[key]);
      if (first === undefined || others.some((value) => value !== first)) return null;
      return first;
    },
    change: (key, value) => {
      for (const { environmentId } of macs)
        void update({ environmentId, input: { patch: { [key]: value } } });
    },
  };
}
