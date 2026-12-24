import type { ComponentProps } from "react";
import { Pressable } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { Menu } from "../../components/ui/Menu";

/** A row in a settings card that opens a short list. */
export function ChoiceRow(props: {
  readonly icon: ComponentProps<typeof ListRowLayout>["icon"];
  readonly label: string;
  readonly choices: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly onChoose: (id: string) => void;
}) {
  const { icon, label, choices, onChoose } = props;
  return (
    <Menu
      actions={choices.map((choice) => ({ id: choice.id, title: choice.label }))}
      accessibilityLabel={label}
      onPressAction={({ nativeEvent }) => onChoose(nativeEvent.event)}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        className="bg-grouped-card active:bg-row-hover"
      >
        <ListRowLayout
          icon={icon}
          label={label}
          accessory={
            <SymbolView name="chevron.down" size={13} tintColorClassName="accent-icon-muted" />
          }
        />
      </Pressable>
    </Menu>
  );
}
