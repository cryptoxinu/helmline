// iOS's say on notifications, and this phone's entry in the settings of every connected Mac.
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { phoneChange, type PhoneEntry, type Phones } from "@t3tools/fork-core/phones";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Atom from "effect/reactivity/Atom";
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

type Address = Pick<PhoneEntry, "name" | "token" | "app" | "sandbox">;

/** What iOS allows. */
type Permission = "checking" | "unasked" | "off" | "on";

function toAddress(token: Notifications.DevicePushToken | null): Address | null {
  const app = Constants.expoConfig?.ios?.bundleIdentifier;
  if (app === undefined || typeof token?.data !== "string") return null;
  return {
    name: Constants.deviceName ?? "iPhone",
    token: token.data,
    app,
    sandbox: resolveApsEnvironment(Constants.expoConfig?.extra?.appVariant) === "sandbox",
  };
}

/** Without Apple's answer, for example offline, there is none until the next look. */
const readAddress = (): Promise<Address | null> =>
  Notifications.getDevicePushTokenAsync()
    .catch(() => null)
    .then(toAddress);

function toPermission(
  status: Pick<Notifications.NotificationPermissionsStatus, "granted" | "canAskAgain">,
): Permission {
  if (status.granted) return "on";
  return status.canAskAgain ? "unasked" : "off";
}

const permissionAtom = makePermissionStatusAtom<Permission>({
  label: "mobile:notifications",
  initial: "checking",
  read: async () =>
    Platform.OS === "ios" ? toPermission(await Notifications.getPermissionsAsync()) : "off",
});

/** Where Apple finds this phone. Offline, iOS gives no answer at all, so nothing waits for it. */
const addressAtom = makePermissionStatusAtom<Address | null>({
  label: "mobile:notifications:address",
  initial: null,
  read: async () => {
    if (Platform.OS !== "ios") return null;
    return (await Notifications.getPermissionsAsync()).granted ? readAddress() : null;
  },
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
  const isWanted = useWantsCards() && permission === "on";
  return new Set(
    isWanted
      ? [...configs].flatMap(([id, { settings }]) => (settings.canTellPhones ? [id] : []))
      : [],
  );
}

/** What is on its way to each Mac. One that loses it later is told again. */
const sent = new Map<string, string>();

type Macs = Atom.Type<typeof environmentServerConfigsAtom>;

function tellMacs(
  configs: Macs,
  id: string,
  mineOn: (environmentId: EnvironmentId) => PhoneEntry | null,
  save: (environmentId: EnvironmentId, phones: Phones) => Promise<unknown>,
): void {
  for (const [environmentId, { settings }] of configs) {
    const mine = mineOn(environmentId);
    const entry = JSON.stringify(mine);
    const phones = phoneChange(settings.phonesToTell, id, mine);
    if (phones === null || sent.get(environmentId) === entry) continue;
    if (!appAtomRegistry.get(serverEnvironment.updateSettings.permissionAtom(environmentId)))
      continue;
    sent.set(environmentId, entry);
    void save(environmentId, phones).finally(() => {
      if (sent.get(environmentId) === entry) sent.delete(environmentId);
    });
  }
}

/** After a Mac did not take the change, although it is connected. */
const TELL_AGAIN_AFTER_MS = 30_000;

/** Reads the address again when Apple changes it, and when a connection may bring the first one. */
function useCurrentAddress(isAllowed: boolean, isOnline: boolean): Address | null {
  const address = useAtomValue(addressAtom);
  const setAddress = useAtomSet(addressAtom);
  const isMissing = isAllowed && isOnline && address === null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Apple decides when the address changes and iOS only tells listeners.
  useEffect(() => {
    if (!isAllowed) return;
    const keep = (found: Address | null) => {
      if (found !== null) setAddress(found);
    };
    if (isMissing) void readAddress().then(keep);
    // Takes what the listener is given: asking iOS again would call the listener again.
    const listener = Notifications.addPushTokenListener((token) => keep(toAddress(token)));
    return () => listener.remove();
  }, [isAllowed, isMissing, setAddress]);
  return address;
}

/** Keeps every connected Mac's entry for this phone right. Mounted once, with the first tab. */
export function useKeepMacsInformed(): void {
  const permission = useAtomValue(permissionAtom);
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const address = useCurrentAddress(permission === "on", connected.length > 0);
  const results = useWantsResults();
  const configs = useAtomValue(environmentServerConfigsAtom);
  const cards = useAtomValue(cardAddressesAtom);
  const update = useAtomCommand(serverEnvironment.updateSettings, {
    label: "notifications",
    reportFailure: false,
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the settings on the Macs in step with iOS, whichever of them changes or connects.
  useEffect(() => {
    if (permission === "checking" || permission === "unasked") return;
    if (permission === "on" && address === null) return;
    let isCurrent = true;
    const again = new Set<ReturnType<typeof setTimeout>>();
    const save = async (environmentId: EnvironmentId, phones: Phones) => {
      const result = await update({ environmentId, input: { patch: { phonesToTell: phones } } });
      if (result._tag !== "Failure" || !isCurrent) return;
      again.add(setTimeout(() => void save(environmentId, phones), TELL_AGAIN_AFTER_MS));
    };
    void loadOrCreateAgentAwarenessDeviceId().then((id) => {
      const mineOn = (environmentId: EnvironmentId) => {
        if (permission !== "on" || address === null) return null;
        return { ...address, results, card: cards.get(environmentId) ?? null };
      };
      tellMacs(configs, id, mineOn, save);
    });
    return () => {
      isCurrent = false;
      for (const timer of again) clearTimeout(timer);
    };
  }, [permission, address, results, configs, cards, update]);
}

export interface MacReach {
  readonly key: string;
  readonly name: string;
  /** Whether that Mac can send: it needs an Apple key, and has to be connected for us to know. */
  readonly state: "ready" | "noKey" | "offline";
}

export function useNotifications(): {
  readonly permission: Permission;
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
  const setAddress = useAtomSet(addressAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const identities = useAtomValue(environmentIdentitiesAtom);
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const configs = useAtomValue(environmentServerConfigsAtom);
  return {
    permission,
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
      if (permission !== "unasked") return void Linking.openSettings();
      void Notifications.requestPermissionsAsync().then((answer) => {
        setPermission(toPermission(answer));
        if (answer.granted) void readAddress().then(setAddress);
      });
    },
    setResults: (results) => void savePreferences({ notificationsOnlyWhenNeeded: !results }),
    setOnLockScreen: (liveActivitiesEnabled) => void savePreferences({ liveActivitiesEnabled }),
  };
}
