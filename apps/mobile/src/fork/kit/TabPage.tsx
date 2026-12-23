import { use, type ReactNode } from "react";

import { SettingsScreen } from "../../features/settings/components/SettingsScreen";
import { NativeWorkspaceTabActivityContext } from "../../native/v5-workspace-context";

/** A whole tab of ours: the bar with its title, then the page once the tab has been opened. */
export function TabPage(props: {
  readonly title: string;
  readonly trailing?: ReactNode;
  readonly children: ReactNode;
}) {
  const headerOnly = use(NativeWorkspaceTabActivityContext)?.headerOnly === true;
  return (
    <SettingsScreen title={props.title} trailing={props.trailing} workspaceRoot>
      {headerOnly ? null : props.children}
    </SettingsScreen>
  );
}
