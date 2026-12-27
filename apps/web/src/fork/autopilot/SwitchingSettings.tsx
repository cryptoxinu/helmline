import { COMPANY_SWITCH } from "@t3tools/fork-core/limits";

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
        title={COMPANY_SWITCH.title}
        description={COMPANY_SWITCH.detail}
      />
    </>
  );
}
