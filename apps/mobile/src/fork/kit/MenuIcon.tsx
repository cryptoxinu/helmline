import { Pressable } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { Menu } from "../../components/ui/Menu";
import type { MenuProps } from "../../components/ui/Menu.types";

export type RowMenu = MenuProps["actions"];

/** The arrow at the end of a filled button that opens its other choices. */
export function MenuIcon(props: {
  readonly label: string;
  readonly menu: RowMenu;
  readonly onMenu: (id: string) => void;
}) {
  return (
    <Menu
      actions={props.menu}
      accessibilityLabel={props.label}
      onPressAction={({ nativeEvent }) => props.onMenu(nativeEvent.event)}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.label}
        className="h-11 w-10 items-center justify-center pr-1"
      >
        <SymbolView
          name="chevron.down"
          size={12}
          tintColorClassName="accent-prominent-action-foreground"
        />
      </Pressable>
    </Menu>
  );
}
