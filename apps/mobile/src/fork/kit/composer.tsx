import type { ComponentProps, ReactNode } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";

type Icon = ComponentProps<typeof SymbolView>["name"];

export const PLAN_ICON: Icon = { ios: "checklist", android: "visibility" };
export const WAIT_ICON: Icon = { ios: "clock", android: "error" };
export const LIMIT_ICON: Icon = { ios: "exclamationmark.triangle", android: "error" };

/** A round switch in the message box, tinted while it is on. */
export function RoundSwitch(props: {
  readonly icon: Icon;
  readonly label: string;
  readonly hint: string;
  readonly on: boolean;
  /** Dimmed. It can still be pressed, to hear why it does not change. */
  readonly isDim: boolean;
  readonly isLarge: boolean;
  readonly onPress: () => void;
}) {
  const { on } = props;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={props.label}
      accessibilityHint={props.hint}
      accessibilityState={{ checked: on, disabled: props.isDim }}
      onPress={props.onPress}
      className={`size-[44px] shrink-0 items-center justify-center active:opacity-70 ${props.isDim ? "opacity-45" : ""}`}
    >
      <View
        className={`size-[32px] items-center justify-center rounded-full ${on ? "bg-sky-500/20" : ""}`}
      >
        <SymbolView
          name={props.icon}
          size={props.isLarge ? 21 : 17}
          tintColorClassName={on ? "accent-sky-600" : "accent-icon"}
          type="monochrome"
        />
      </View>
    </Pressable>
  );
}

/** A card of its own on top of the message box. */
export function ComposerCard(props: { readonly icon: Icon; readonly children: ReactNode }) {
  return (
    <View
      className="mb-2 flex-row flex-wrap items-center gap-x-2 gap-y-1 rounded-3xl bg-grouped-card py-1.5 pr-1.5 pl-4"
      style={{ borderCurve: "continuous" }}
    >
      <SymbolView name={props.icon} size={17} tintColorClassName="accent-icon" />
      {props.children}
    </View>
  );
}
