import { Pressable } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import { Menu } from "../../components/ui/Menu";
import { useHasLargeText } from "./largeText";
import type { RowMenu } from "./RowActions";

export function MenuButton(props: {
  readonly label: string;
  readonly hint: string;
  readonly menu: RowMenu;
  readonly onMenu: (id: string) => void;
}) {
  const width = useHasLargeText() ? "" : "max-w-44";
  return (
    <Menu
      actions={props.menu}
      accessibilityLabel={props.hint}
      onPressAction={({ nativeEvent }) => props.onMenu(nativeEvent.event)}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${props.hint}, ${props.label}`}
        className={`min-h-11 ${width} flex-row items-center gap-1`}
      >
        <AppText className="shrink text-sm font-t3-medium text-foreground-muted" numberOfLines={1}>
          {props.label}
        </AppText>
        <SymbolView name="chevron.down" size={11} tintColorClassName="accent-icon-muted" />
      </Pressable>
    </Menu>
  );
}
