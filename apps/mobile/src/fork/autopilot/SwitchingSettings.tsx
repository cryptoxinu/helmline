import { ACCOUNT_SWITCH_DETAIL } from "@t3tools/fork-core/adapters/vendors";
import { lostConnectionNote } from "@t3tools/fork-core/connection";
import { COMPANY_SWITCH } from "@t3tools/fork-core/limits";

import { type SwitchKey, useSwitching } from "../adapters/switching";
import { FactRow, SettingSection } from "../kit/SettingsPage";
import { SettingSwitch } from "../kit/SettingSwitch";

const SWITCHES = [
  {
    key: "switchAccountsAtLimit",
    icon: "arrow.left.arrow.right",
    label: "Use another account",
    subtitle: ACCOUNT_SWITCH_DETAIL,
  },
  {
    key: "switchProvidersAtLimit",
    icon: "arrow.triangle.branch",
    label: COMPANY_SWITCH.title,
    subtitle: COMPANY_SWITCH.detail,
  },
] as const satisfies ReadonlyArray<{ readonly key: SwitchKey; readonly [name: string]: string }>;

const LOST_CONNECTION = lostConnectionNote("Continue after restart");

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
      <FactRow
        icon="arrow.uturn.forward"
        label={LOST_CONNECTION.title}
        value={LOST_CONNECTION.detail}
      />
    </SettingSection>
  );
}
