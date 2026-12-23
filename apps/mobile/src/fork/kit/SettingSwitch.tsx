import type { ComponentProps } from "react";
import { SettingsSwitchRow } from "../../features/settings/components/SettingsSwitchRow";

/** One switch for a setting of ours, in the look of upstream's settings pages. */
export function SettingSwitch(props: ComponentProps<typeof SettingsSwitchRow>) {
  return <SettingsSwitchRow {...props} />;
}
