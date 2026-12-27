import { ACCOUNT_SWITCH_DETAIL } from "@t3tools/fork-core/adapters/vendors";
import { lostConnectionNote } from "@t3tools/fork-core/connection";
import { COMPANY_SWITCH } from "@t3tools/fork-core/limits";

import { SettingSwitch } from "../kit/SettingSwitch";
import { SettingsRow } from "../kit/settings";

const LOST_CONNECTION = lostConnectionNote("Continue threads after restarts");

export function SwitchingSettings() {
  return (
    <>
      <SettingSwitch
        settingKey="switchAccountsAtLimit"
        title="Switch to another account at a limit"
        description={ACCOUNT_SWITCH_DETAIL}
      />
      <SettingSwitch
        settingKey="switchProvidersAtLimit"
        title={COMPANY_SWITCH.title}
        description={COMPANY_SWITCH.detail}
      />
      <SettingsRow title={LOST_CONNECTION.title} description={LOST_CONNECTION.detail} />
    </>
  );
}
