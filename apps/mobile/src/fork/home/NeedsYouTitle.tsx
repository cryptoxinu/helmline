import { View } from "react-native";

import { titleOf } from "../adapters/needsYouFirst";
import { Text } from "../kit/Card";

/** Our titles between T3's rows, or null for a row that T3 draws. */
export function needsYouTitle(row: Parameters<typeof titleOf>[0]) {
  const title = titleOf(row);
  if (title === null) return null;
  return (
    <View
      accessible
      accessibilityRole="header"
      className="min-h-8 flex-row items-center gap-2 px-5"
    >
      <Text className="min-w-0 flex-1 text-xs font-t3-medium text-foreground-muted">
        {title.name}
      </Text>
      {title.count === null ? null : (
        <Text className="text-xs tabular-nums text-foreground-muted">{title.count}</Text>
      )}
    </View>
  );
}
