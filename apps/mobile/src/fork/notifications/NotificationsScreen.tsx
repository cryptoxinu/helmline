import { type MacReach, useNotifications } from "../adapters/notifications";
import { FactRow, SettingSection, SettingsPage } from "../kit/SettingsPage";
import { SettingSwitch } from "../kit/SettingSwitch";

const REACH: Readonly<Record<MacReach["state"], string>> = {
  ready: "Ready",
  noKey: "Needs an Apple key",
  offline: "Not connected",
};

export function NotificationsScreen() {
  const { permission, results, onLockScreen, macs, ...set } = useNotifications();
  const isOn = permission === "on";
  return (
    <SettingsPage title="Notifications">
      <SettingSection
        title="Tell me"
        footer="Your Mac sends these straight to Apple, with the thread's name and a few fixed words. No code, no messages."
      >
        <SettingSwitch
          icon="bell.badge"
          label="When a thread needs me"
          subtitle={
            permission === "off"
              ? "Turned off in iOS Settings."
              : "Questions, permissions and errors."
          }
          value={isOn}
          disabled={permission === "checking"}
          onValueChange={set.change}
        />
        <SettingSwitch
          icon="checkmark.circle"
          label="When a thread finishes"
          value={isOn && results}
          disabled={!isOn}
          onValueChange={set.setResults}
        />
        <SettingSwitch
          icon="iphone"
          label="Show work on the Lock Screen"
          subtitle="A card with the threads at work, kept current by your Mac."
          value={isOn && onLockScreen}
          disabled={!isOn}
          onValueChange={set.setOnLockScreen}
        />
      </SettingSection>
      {macs.length === 0 ? null : (
        <SettingSection
          title="Your Macs"
          footer={
            macs.some(({ state }) => state === "noKey")
              ? "A Mac needs a push key from your Apple developer account before it can send. Put the file in its Helmline folder, under push."
              : undefined
          }
        >
          {macs.map(({ key, name, state }) => (
            <FactRow key={key} icon="desktopcomputer" label={name} value={REACH[state]} />
          ))}
        </SettingSection>
      )}
    </SettingsPage>
  );
}
