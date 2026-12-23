// iOS's say on notifications, and this phone's entry in the settings of every connected Mac.
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { withPhone, type TellPhone } from "@t3tools/fork-core/phones";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, type Atom } from "effect/reactivity";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { Linking, Platform } from "react-native";

import { resolveApsEnvironment } from "../../features/agent-awareness/registrationPayload";
import { makePermissionStatusAtom } from "../../lib/permissionStatusAtom";
import { loadOrCreateAgentAwarenessDeviceId } from "../../persistence/imperative";
import { appAtomRegistry } from "../../state/atom-registry";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { connectedEnvironmentIdsAtom, environmentIdentitiesAtom } from "../../state/presentation";
import { environmentServerConfigsAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { cardAddressesAtom } from "./cards";

type Address = Pick<TellPhone, "id" | "name" | "token" | "app" | "sandbox">;

/** What iOS allows; with `on`, where Apple finds this phone. */
type Permission =
  | { readonly is: "checking" | "unasked" | "off" }
  | { readonly is: "on"; readonly address: Address | null };

async function readAddress(): Promise<Address | null> {
  const app = Constants.expoConfig?.ios?.bundleIdentifier;
  if (app === undefined) return null;
  // Without Apple's answer, for example offline, the entry stays as it is until the next look.
  const token = await Notifications.getDevicePushTokenAsync().catch(() => null);
  if (typeof token?.data !== "string") return null;
  return {
    id: await loadOrCreateAgentAwarenessDeviceId(),
    name: Constants.deviceName ?? "iPhone",
    token: token.data,
    app,
    sandbox: resolveApsEnvironment(Constants.expoConfig?.extra?.appVariant) === "sandbox",
  };
}

async function toPermission(
  status: Pick<Notifications.NotificationPermissionsStatus, "granted" | "canAskAgain">,
): Promise<Permission> {
  if (status.granted) return { is: "on", address: await readAddress() };
  return { is: status.canAskAgain ? "unasked" : "off" };
}

const permissionAtom = makePermissionStatusAtom<Permission>({
  label: "mobile:notifications",
  initial: { is: "checking" },
  read: async () =>
    Platform.OS === "ios" ? toPermission(await Notifications.getPermissionsAsync()) : { is: "off" },
});

function useWantsResults(): boolean {
  const preferences = useAtomValue(mobilePreferencesAtom);
  return !(
    AsyncResult.isSuccess(preferences) && preferences.value.notificationsOnlyWhenNeeded === true
  );
}

function useWantsCards(): boolean {
  const preferences = useAtomValue(mobilePreferencesAtom);
  return !(AsyncResult.isSuccess(preferences) && preferences.value.liveActivitiesEnabled === false);
}

/** The Macs that may keep a card on the Lock Screen: they have to be able to change it. */
export function useMacsWithCards(): ReadonlySet<EnvironmentId> {
  const permission = useAtomValue(permissionAtom);
  const configs = useAtomValue(environmentServerConfigsAtom);
  const isWanted = useWantsCards() && permission.is === "on";
  return new Set(
    isWanted
      ? [...configs].flatMap(([id, { settings }]) => (settings.canTellPhones ? [id] : []))
      : [],
  );
}

/** What each Mac was told and has not shown yet. One that loses it later is told again. */
const sent = new Map<string, string>();

type Macs = Atom.Type<typeof environmentServerConfigsAtom>;

function tellMacs(
  configs: Macs,
  mineOn: (environmentId: EnvironmentId) => TellPhone | { readonly id: string },
  save: (
    environmentId: EnvironmentId,
    phones: ReadonlyArray<TellPhone>,
  ) => Promise<AsyncResult.AsyncResult<unknown, unknown>>,
): void {
  for (const [environmentId, { settings }] of configs) {
    const mine = mineOn(environmentId);
    const entry = JSON.stringify(mine);
    const phones = withPhone(settings.phones, mine);
    if (phones === null) sent.delete(environmentId);
    if (phones === null || sent.get(environmentId) === entry) continue;
    if (!appAtomRegistry.get(serverEnvironment.updateSettings.permissionAtom(environmentId)))
      continue;
    sent.set(environmentId, entry);
    void save(environmentId, phones).then((answer) => {
      if (!AsyncResult.isSuccess(answer)) sent.delete(environmentId);
    });
  }
}

/** Keeps every connected Mac's entry for this phone right. Mounted once, with the first tab. */
export function useKeepMacsInformed(): void {
  const permission = useAtomValue(permissionAtom);
  const results = useWantsResults();
  const configs = useAtomValue(environmentServerConfigsAtom);
  const cards = useAtomValue(cardAddressesAtom);
  const update = useAtomCommand(serverEnvironment.updateSettings, {
    label: "notifications",
    reportFailure: false,
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the settings on the Macs in step with iOS, whichever of them changes or connects.
  useEffect(() => {
    if (permission.is === "checking" || permission.is === "unasked") return;
    if (permission.is === "on" && permission.address === null) return;
    void loadOrCreateAgentAwarenessDeviceId().then((id) => {
      const mineOn = (environmentId: EnvironmentId) => {
        if (permission.is !== "on" || permission.address === null) return { id };
        const card = cards.get(environmentId);
        return { ...permission.address, results, ...(card === undefined ? {} : { card }) };
      };
      tellMacs(configs, mineOn, (environmentId, phones) =>
        update({ environmentId, input: { patch: { phones: [...phones] } } }),
      );
    });
  }, [permission, results, configs, cards, update]);
}

export interface MacReach {
  readonly key: string;
  readonly name: string;
  /** Whether that Mac can send: it needs an Apple key, and has to be connected for us to know. */
  readonly state: "ready" | "noKey" | "offline";
}

export function useNotifications(): {
  readonly permission: Permission["is"];
  readonly results: boolean;
  readonly onLockScreen: boolean;
  readonly macs: ReadonlyArray<MacReach>;
  /** Asks once; after that only iOS's own page can change it, so that opens. */
  readonly change: () => void;
  readonly setResults: (results: boolean) => void;
  readonly setOnLockScreen: (onLockScreen: boolean) => void;
} {
  const permission = useAtomValue(permissionAtom);
  const setPermission = useAtomSet(permissionAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const identities = useAtomValue(environmentIdentitiesAtom);
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const configs = useAtomValue(environmentServerConfigsAtom);
  return {
    permission: permission.is,
    results: useWantsResults(),
    onLockScreen: useWantsCards(),
    macs: identities.map(({ environmentId, label }) => ({
      key: environmentId,
      name: label,
      state: !connected.includes(environmentId)
        ? "offline"
        : configs.get(environmentId)?.settings.canTellPhones === true
          ? "ready"
          : "noKey",
    })),
    change: () => {
      if (permission.is !== "unasked") return void Linking.openSettings();
      void Notifications.requestPermissionsAsync().then(async (answer) =>
        setPermission(await toPermission(answer)),
      );
    },
    setResults: (results) => void savePreferences({ notificationsOnlyWhenNeeded: !results }),
    setOnLockScreen: (liveActivitiesEnabled) => void savePreferences({ liveActivitiesEnabled }),
  };
}
