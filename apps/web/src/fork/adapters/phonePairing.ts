// Makes the code that pairs a phone with this Mac, and hears when a phone has used it.
import {
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthStandardClientScopes,
} from "@t3tools/contracts";
import { buildPairingAppLink } from "@t3tools/shared/remote";
import * as DateTime from "effect/DateTime";
import {
  isQrShareableEndpoint,
  isTailscaleHttpsEndpoint,
} from "../../components/settings/ConnectionsSettings.logic";
import { resolveDesktopPairingUrl } from "../../components/settings/pairingUrls";
import { useNowAfter } from "../../hooks/useDeadline";
import { authEnvironment } from "../../state/auth";
import { desktopNetworkAccessStateAtom } from "../../state/desktopNetworkAccess";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";

export interface PairingCode {
  /** What the phone reads from the picture. */
  readonly link: string;
  /** Epoch milliseconds. */
  readonly endsAt: number;
}

export interface PhonePairing {
  /** How a phone reaches this Mac; null when it cannot. */
  readonly wayIn: "tailscale" | "sameNetwork" | null;
  /** The ways in are not known yet. */
  readonly isLooking: boolean;
  readonly phones: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  /** @returns null when it could not be made */
  readonly makeCode: () => Promise<PairingCode | null>;
}

/** @returns null where no phone can be paired: in a browser, or without the right to let others in */
export function usePhonePairing(): PhonePairing | null {
  const environmentId = usePrimaryEnvironmentId();
  const canRead = useEnvironmentScope(environmentId, AuthAccessReadScope);
  const mayPair = useEnvironmentScope(environmentId, AuthAccessWriteScope);
  const isMac = window.desktopBridge !== undefined && environmentId !== null && mayPair;
  const network = useEnvironmentQuery(isMac ? desktopNetworkAccessStateAtom : null);
  const access = useEnvironmentQuery(
    isMac && canRead ? authEnvironment.accessChanges({ environmentId, input: null }) : null,
  );
  const create = useAtomCommand(authEnvironment.createPairingCredential, { reportFailure: false });
  if (!isMac) return null;

  const ways = (network.data?.advertisedEndpoints ?? []).filter(
    (endpoint) => endpoint.status === "available" && isQrShareableEndpoint(endpoint),
  );
  const way = ways.find(isTailscaleHttpsEndpoint) ?? ways[0];
  const sessions = access.data?.type === "snapshot" ? access.data.payload.clientSessions : [];
  return {
    wayIn: way === undefined ? null : isTailscaleHttpsEndpoint(way) ? "tailscale" : "sameNetwork",
    isLooking: network.isPending && network.data === null,
    phones: sessions
      .filter(({ client }) => client.deviceType === "mobile" || client.deviceType === "tablet")
      .map(({ sessionId, client }) => ({ id: sessionId, name: client.label ?? "iPhone" })),
    makeCode: async () => {
      if (way === undefined) return null;
      const made = await create({
        environmentId,
        input: { scopes: [...AuthStandardClientScopes] },
      });
      if (made._tag !== "Success") return null;
      const { credential, expiresAt } = made.value;
      return {
        link: buildPairingAppLink(resolveDesktopPairingUrl(way.httpBaseUrl, credential)),
        endsAt: DateTime.toEpochMillis(expiresAt),
      };
    },
  };
}

/** Whether that moment has passed; the page is drawn again when it does. */
export const useHasPassed = (at: number | null): boolean => useNowAfter(at) >= (at ?? Infinity);
