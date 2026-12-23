import { SettingSwitch } from "../kit/SettingSwitch";

export function SwitchingSettings() {
  return (
    <>
      <SettingSwitch
        settingKey="switchAccountsAtLimit"
        title="Switch to another account at a limit"
        description="When an account runs out, its threads continue on your other account of the same provider."
      />
      <SettingSwitch
        settingKey="switchProvidersAtLimit"
        title="Switch to another provider at a limit"
        description="Used when no account of the same provider has room. The thread continues with that provider's model."
      />
    </>
  );
}
