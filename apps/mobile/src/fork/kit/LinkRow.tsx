import { Pressable } from "react-native";

import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";

/** A row in a card that leads to another page. */
export function LinkRow(props: {
  readonly icon?: AppSymbolName;
  readonly label: string;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      className="min-h-12 flex-row items-center gap-3 px-4 active:bg-row-hover"
      onPress={props.onPress}
    >
      {props.icon === undefined ? null : (
        <SymbolView name={props.icon} size={18} tintColorClassName="accent-foreground" />
      )}
      <AppText className="flex-1 text-base">{props.label}</AppText>
      <SymbolView name="chevron.right" size={13} tintColorClassName="accent-icon-muted" />
    </Pressable>
  );
}
