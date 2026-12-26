import type { ServerSettings } from "@t3tools/contracts/settings";
import { ScopedSwitch } from "../../components/settings/ScopedSwitch";
import { SettingsRow } from "../../components/settings/settingsLayout";
import {
  useScopedSettings,
  useUpdateScopedSettings,
} from "../../components/settings/useScopedSettings";

type SwitchKey = "switchAccountsAtLimit" | "switchProvidersAtLimit";

/** One switch for a setting of ours, in the look of upstream's settings pages. */
export function SettingSwitch(props: {
  readonly settingKey: SwitchKey & keyof ServerSettings;
  readonly title: string;
  readonly description: string;
}) {
  const { settingKey, title, description } = props;
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  return (
    <SettingsRow
      serverScoped
      title={title}
      description={description}
      settingKeys={[settingKey]}
      control={
        <ScopedSwitch
          settingKeys={[settingKey]}
          checked={settings[settingKey]}
          onCheckedChange={(checked) => updateSettings({ [settingKey]: Boolean(checked) })}
          aria-label={title}
        />
      }
    />
  );
}
