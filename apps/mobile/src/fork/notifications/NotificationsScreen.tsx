import { type MacReach, useNotifications } from "../adapters/notifications";
import { SettingRow, SettingSection, SettingsPage } from "../kit/SettingsPage";
import { SettingSwitch } from "../kit/SettingSwitch";

const REACH: Readonly<Record<MacReach["state"], string>> = {
  ready: "Ready",
  noKey: "Needs an Apple key",
  offline: "Not connected",
};

export function NotificationsScreen() {
  const { permission, results, macs, change, setResults } = useNotifications();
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
          onValueChange={change}
        />
        <SettingSwitch
          icon="checkmark.circle"
          label="When a thread finishes"
          value={isOn && results}
          disabled={!isOn}
          onValueChange={setResults}
        />
      </SettingSection>
      {macs.length === 0 ? null : (
        <SettingSection title="Your Macs">
          {macs.map(({ key, name, state }) => (
            <SettingRow key={key} icon="desktopcomputer" label={name} value={REACH[state]} />
          ))}
        </SettingSection>
      )}
    </SettingsPage>
  );
}
