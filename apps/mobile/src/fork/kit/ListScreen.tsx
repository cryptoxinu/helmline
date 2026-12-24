import type { ReactNode } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RefreshControl } from "../../components/ui/RefreshControl";
import { useContentTopInset } from "../../components/ui/useBarInset";
import { useWorkspaceTabControls } from "../../features/layout/workspace/WorkspaceTabsContext";
import { NativeScrollViewMarker } from "../../native/NativeScrollViewMarker";
import { nativeHeaderScrollEdgeEffects } from "../../native/scrollEdgeEffects";

/** Rows end at the bar. The soft edge leaves them readable behind the title. */
const EDGES = {
  ...nativeHeaderScrollEdgeEffects(Platform.OS, Platform.Version),
  top: "hard",
} as const;

/** A scrolling tab of ours: under the glass bar at the top, clear of the tabs at the bottom. */
export function ListScreen(props: {
  readonly children: ReactNode;
  readonly refreshing?: boolean;
  readonly onRefresh?: () => void;
}) {
  const top = useContentTopInset();
  const insets = useSafeAreaInsets();
  const tabs = useWorkspaceTabControls()?.bottomClearance ?? 0;
  const scroll = (
    <ScrollView
      className="bg-screen"
      style={{ flex: 1 }}
      contentInsetAdjustmentBehavior="never"
      contentInset={Platform.OS === "ios" ? { top } : undefined}
      contentOffset={Platform.OS === "ios" ? { x: 0, y: -top } : undefined}
      showsVerticalScrollIndicator={false}
      refreshControl={
        props.onRefresh === undefined ? undefined : (
          <RefreshControl refreshing={props.refreshing === true} onRefresh={props.onRefresh} />
        )
      }
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingBottom: Math.max(insets.bottom, 24, tabs) + 16,
      }}
    >
      {props.children}
    </ScrollView>
  );
  if (Platform.OS !== "ios") return <View className="flex-1 bg-screen">{scroll}</View>;
  return (
    <NativeScrollViewMarker style={{ flex: 1 }} scrollEdgeEffects={EDGES}>
      {scroll}
    </NativeScrollViewMarker>
  );
}
