import type { ReactNode } from "react";

import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { SettingsRow } from "../../features/settings/components/SettingsRow";
import { SettingsScreen } from "../../features/settings/components/SettingsScreen";
import { SettingsSection } from "../../features/settings/components/SettingsSection";

export { SettingsRow as SettingRow, SettingsSection as SettingSection };

/** A page inside Settings, in the look of upstream's. */
export function SettingsPage(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <SettingsScreen title={props.title}>
      <ScreenScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="gap-6 px-5 pt-4"
      >
        {props.children}
      </ScreenScrollView>
    </SettingsScreen>
  );
}
