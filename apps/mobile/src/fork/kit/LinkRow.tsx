import { Pressable } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";

/** A row in a card that leads to another page. */
export function LinkRow(props: { readonly label: string; readonly onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      className="min-h-12 flex-row items-center px-4 active:bg-row-hover"
      onPress={props.onPress}
    >
      <AppText className="flex-1 text-base">{props.label}</AppText>
      <SymbolView name="chevron.right" size={13} tintColorClassName="accent-icon-muted" />
    </Pressable>
  );
}
