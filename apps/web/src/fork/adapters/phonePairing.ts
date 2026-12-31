// Makes the code that pairs a phone with this Mac, and hears when a phone has used it.
import {
  isTailscaleHttpsEndpoint,
  resolveDirectPairingUrl,
} from "@t3tools/client-runtime/environment-access";
import {
  type AuthClientSession,
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthStandardClientScopes,
} from "@t3tools/contracts/auth";
import type { AdvertisedEndpoint } from "@t3tools/contracts/remoteAccess";
import { buildPairingAppLink } from "@t3tools/shared/remote";
import * as DateTime from "effect/DateTime";
import { useNowAfter } from "../../hooks/useDeadline";
import { authEnvironment } from "../../state/auth";
import { desktopNetworkAccessStateAtom } from "../../state/desktopNetworkAccess";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";

export interface PairingCode {
  readonly id: string;
  /** What the phone reads from the picture. */
  readonly link: string;
  /** Epoch milliseconds. */
  readonly endsAt: number;
}

export type WayIn = "tailscale" | "sameNetwork" | "vpn";

export interface PairedPhone {
  readonly id: string;
  /** The phone itself, which has a new `id` each time it is paired again. */
  readonly device: string;
  readonly name: string;
  readonly isConnected: boolean;
  /** Epoch milliseconds; null when it was paired and never came. */
  readonly lastSeen: number | null;
}

export interface PhonePairing {
  /** How a phone reaches this Mac; null when it cannot. */
  readonly wayIn: WayIn | null;
  /** The ways in, or the phones that are in already, are not known yet. */
  readonly isLooking: boolean;
  readonly phones: ReadonlyArray<PairedPhone>;
  /** The codes that were made and that nobody has used yet, by id. */
  readonly openCodes: ReadonlySet<string>;
  /** @returns null when it could not be made */
  readonly makeCode: () => Promise<PairingCode | null>;
}

const wayOf = ({ provider }: AdvertisedEndpoint): WayIn =>
  provider.id === "tailscale" ? "tailscale" : provider.id === "vpn" ? "vpn" : "sameNetwork";

/** What the app and the command call every phone, which tells nobody which one it is. */
const NO_NAMES = ["Helmline Mobile", "helmline pair"];

function pairedPhone({
  sessionId,
  client,
  connected,
  lastConnectedAt,
  proofKeyThumbprint,
}: AuthClientSession): PairedPhone {
  const kind = client.deviceType === "tablet" ? "iPad" : "iPhone";
  const hasName = client.label !== undefined && !NO_NAMES.includes(client.label);
  return {
    id: sessionId,
    device: proofKeyThumbprint ?? sessionId,
    name: hasName ? client.label : kind,
    isConnected: connected,
    lastSeen: lastConnectedAt === null ? null : DateTime.toEpochMillis(lastConnectedAt),
  };
}

/** The way that works from most places first; then the one that needs nothing on the phone. */
const RANKS: ReadonlyArray<(endpoint: AdvertisedEndpoint) => boolean> = [
  isTailscaleHttpsEndpoint,
  (endpoint) => wayOf(endpoint) === "sameNetwork",
  (endpoint) => wayOf(endpoint) === "tailscale",
  () => true,
];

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
    // A phone that opened a loopback address would reach itself.
    (endpoint) => endpoint.status === "available" && endpoint.reachability !== "loopback",
  );
  const way = RANKS.flatMap((isIt) => ways.find(isIt) ?? [])[0];
  const { clientSessions: sessions = [], pairingLinks = [] } =
    access.data?.type === "snapshot" ? access.data.payload : {};
  return {
    wayIn: way === undefined ? null : wayOf(way),
    isLooking:
      (network.isPending && network.data === null) || (access.isPending && access.data === null),
    phones: sessions
      .filter(({ client }) => client.deviceType === "mobile" || client.deviceType === "tablet")
      .map(pairedPhone),
    openCodes: new Set(pairingLinks.map(({ id }) => id)),
    makeCode: async () => {
      if (way === undefined) return null;
      const made = await create({
        environmentId,
        // Nobody can hand on a right they do not have.
        input: {
          scopes: AuthStandardClientScopes.filter((scope) =>
            readEnvironmentScope(environmentId, scope),
          ),
        },
      });
      if (made._tag !== "Success") return null;
      const { id, credential, expiresAt } = made.value;
      return {
        id,
        link: buildPairingAppLink(resolveDirectPairingUrl(way.httpBaseUrl, credential)),
        endsAt: DateTime.toEpochMillis(expiresAt),
      };
    },
  };
}

/** Whether that moment has passed; the page is drawn again when it does. */
export const useHasPassed = (at: number | null): boolean => useNowAfter(at) >= (at ?? Infinity);
