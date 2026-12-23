import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";

import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { SettingsScreen } from "../../features/settings/components/SettingsScreen";
import { SettingsSection } from "../../features/settings/components/SettingsSection";

export { SettingsSection as SettingSection };

/** A row that only says something. It leads nowhere, so it has no arrow. */
export function FactRow(props: {
  readonly icon: ComponentProps<typeof ListRowLayout>["icon"];
  readonly label: string;
  readonly value: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${props.label}, ${props.value}`}
      className="bg-grouped-card"
    >
      <ListRowLayout icon={props.icon} label={props.label} detail={props.value} />
    </View>
  );
}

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
