// The switch on each Mac that lets this phone in from the internet, in that Mac's own settings.
import { useAtomValue } from "@effect/atom-react";
import { AuthAccessWriteScope } from "@t3tools/contracts/auth";
import { type InternetAccess, isTailscaleAddress } from "@t3tools/fork-core/internet";
import { useNowMinuteMs } from "../../lib/clock";
import { connectedEnvironmentIdsAtom, environmentIdentitiesAtom } from "../../state/presentation";
import { environmentServerConfigsAtom, serverEnvironment } from "../../state/server";
import { useEnvironmentsWithScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { useSavedRemoteConnections } from "../../state/use-remote-environment-registry";

export interface InternetMac {
  readonly key: string;
  readonly name: string;
  readonly access: InternetAccess;
  /** Whether this phone knows the Mac by the address that also works from the internet. */
  readonly hasAddress: boolean;
  /** Whether this phone was given the right to change who gets in. */
  readonly mayChange: boolean;
  /** @param length how long from now, in milliseconds; null turns it off */
  readonly change: (length: number | null) => void;
}

/** The connected Macs. One that is out of reach cannot be told to open, so it is not here. */
export function useInternetMacs(): { readonly macs: ReadonlyArray<InternetMac>; now: number } {
  const identities = useAtomValue(environmentIdentitiesAtom);
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const configs = useAtomValue(environmentServerConfigsAtom);
  const { savedConnectionsById } = useSavedRemoteConnections();
  const update = useAtomCommand(serverEnvironment.updateSettings, "access from the internet");
  const permitted = useEnvironmentsWithScope(identities, AuthAccessWriteScope);
  const macs = identities.flatMap(({ environmentId, label }) => {
    const settings = configs.get(environmentId)?.settings;
    if (settings === undefined || !connected.includes(environmentId)) return [];
    return [
      {
        key: environmentId,
        name: label,
        access: { until: settings.openToInternetUntil, state: settings.internetDoor },
        hasAddress: isTailscaleAddress(savedConnectionsById[environmentId]?.httpBaseUrl),
        mayChange: permitted.has(environmentId),
        change: (length: number | null) => {
          const openToInternetUntil = length === null ? null : Date.now() + length;
          void update({ environmentId, input: { patch: { openToInternetUntil } } });
        },
      },
    ];
  });
  return { macs, now: useNowMinuteMs() };
}
