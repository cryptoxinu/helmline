import type { ComponentProps, ReactNode } from "react";
import { Pressable, useWindowDimensions, View, type ColorValue } from "react-native";
import { withUniwind } from "uniwind";

import { Menu } from "../../components/ui/Menu";
import type { MenuProps } from "../../components/ui/Menu.types";
import { ThreadSwipeable } from "../../features/home/thread-swipe-actions";

/** Upstream paints the row over its buttons, so it needs the card's colour as a value. */
const Swipeable = withUniwind(
  function CardSwipeable({
    backgroundColor = "transparent",
    ...rest
  }: Omit<ComponentProps<typeof ThreadSwipeable>, "backgroundColor"> & {
    readonly backgroundColor?: ColorValue;
  }) {
    return <ThreadSwipeable {...rest} backgroundColor={backgroundColor} />;
  },
  { backgroundColor: { fromClassName: "surfaceClassName", styleProperty: "backgroundColor" } },
);

export type RowMenu = MenuProps["actions"];

/** A row that opens on tap, shows a menu on a long press, and swipes away when it is done. */
export function RowActions(props: {
  readonly rowKey: string;
  readonly title: string;
  readonly label: string;
  readonly menu: RowMenu;
  readonly onMenu: (id: string) => void;
  readonly onOpen: () => void;
  /** Left out when the thread cannot be marked done from here. */
  readonly onDone: (() => void) | null;
  readonly children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const row = (close: () => void) => {
    const pressable = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.label}
        className="px-4 py-3 active:bg-row-hover"
        onPress={() => {
          close();
          props.onOpen();
        }}
      >
        {props.children}
      </Pressable>
    );
    if (props.menu.length === 0) return pressable;
    return (
      <Menu
        actions={props.menu}
        accessibilityLabel={props.label}
        onPressAction={({ nativeEvent }) => props.onMenu(nativeEvent.event)}
        shouldOpenOnLongPress
      >
        {pressable}
      </Menu>
    );
  };
  if (props.onDone === null) return <View>{row(() => {})}</View>;
  return (
    <Swipeable
      threadKey={props.rowKey}
      threadTitle={props.title}
      surfaceClassName="bg-grouped-card"
      fullSwipeAction="primary"
      fullSwipeWidth={width - 32}
      onDelete={() => {}}
      primaryAction={{
        accessibilityLabel: `Mark ${props.title} done`,
        icon: "checkmark",
        label: "Done",
        onPress: props.onDone,
      }}
      secondaryAction={null}
    >
      {row}
    </Swipeable>
  );
}
