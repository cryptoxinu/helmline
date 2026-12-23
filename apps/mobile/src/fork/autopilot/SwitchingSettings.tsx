import { type SwitchKey, useSwitching } from "../adapters/switching";
import { SettingSection } from "../kit/SettingsPage";
import { SettingSwitch } from "../kit/SettingSwitch";

const SWITCHES = [
  {
    key: "switchAccountsAtLimit",
    icon: "arrow.left.arrow.right",
    label: "Use another account",
    subtitle: "Threads go on with your other account of the same provider.",
  },
  {
    key: "switchProvidersAtLimit",
    icon: "arrow.triangle.branch",
    label: "Use another provider",
    subtitle: "Only when no account of the same provider has room.",
  },
] as const satisfies ReadonlyArray<{ readonly key: SwitchKey; readonly [name: string]: string }>;

export function SwitchingSettings() {
  const { isConnected, valueOf, change } = useSwitching();
  return (
    <SettingSection title="When an account runs out">
      {SWITCHES.map(({ key, ...words }) => (
        <SettingSwitch
          key={key}
          {...words}
          value={valueOf(key)}
          disabled={!isConnected}
          onValueChange={(value) => change(key, value)}
        />
      ))}
    </SettingSection>
  );
}
