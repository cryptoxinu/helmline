import { SettingSwitch } from "../kit/SettingSwitch";

type SwitchKey = "switchAccountsAtLimit" | "switchProvidersAtLimit";

export interface SwitchingSettingsProps {
  /** Null when the chosen computers disagree. */
  readonly valueOf: (key: SwitchKey) => boolean | null;
  readonly isDisabled: (key: SwitchKey) => boolean;
  readonly write: (patch: { readonly [key in SwitchKey]?: boolean }) => void;
}

export function SwitchingSettings({ valueOf, isDisabled, write }: SwitchingSettingsProps) {
  return (
    <>
      <SettingSwitch
        icon="arrow.left.arrow.right"
        label="Switch to another account"
        subtitle="At a limit, threads continue on your other account of the same provider."
        value={valueOf("switchAccountsAtLimit")}
        disabled={isDisabled("switchAccountsAtLimit")}
        onValueChange={(value) => write({ switchAccountsAtLimit: value })}
      />
      <SettingSwitch
        icon="arrow.triangle.branch"
        label="Switch to another provider"
        subtitle="Used when no account of the same provider has room."
        value={valueOf("switchProvidersAtLimit")}
        disabled={isDisabled("switchProvidersAtLimit")}
        onValueChange={(value) => write({ switchProvidersAtLimit: value })}
      />
    </>
  );
}
