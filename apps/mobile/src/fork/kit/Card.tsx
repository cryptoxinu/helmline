import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";

export { AppText as Text } from "../../components/ui/AppText";

export function Card(props: { readonly children: ReactNode }) {
  return (
    <View
      className="overflow-hidden rounded-3xl bg-grouped-card"
      style={{ borderCurve: "continuous" }}
    >
      {props.children}
    </View>
  );
}

/** A hairline that starts where the text does. */
export function CardLine() {
  return <View className="ml-4 h-px bg-foreground/10" />;
}

/** The black pill on a row that waits for the person. The whole row is the button. */
export function Pill(props: { readonly label: string }) {
  return (
    <View className="rounded-full bg-prominent-action px-4 py-2">
      <AppText className="text-sm font-t3-semibold text-prominent-action-foreground">
        {props.label}
      </AppText>
    </View>
  );
}

/** A section title that folds its section. */
export function FoldTitle(props: {
  readonly mark: ReactNode;
  readonly title: string;
  readonly count: number;
  readonly open: boolean;
  readonly onPress: (() => void) | null;
}) {
  return (
    <Pressable
      accessibilityRole={props.onPress === null ? "header" : "button"}
      accessibilityLabel={`${props.title}, ${props.count}`}
      accessibilityState={props.onPress === null ? undefined : { expanded: props.open }}
      disabled={props.onPress === null}
      onPress={props.onPress ?? undefined}
      className="min-h-11 flex-row items-center gap-2 px-1 pt-3"
    >
      {props.mark}
      <AppText className="text-base font-t3-semibold">{props.title}</AppText>
      <AppText className="text-base text-foreground-muted">{props.count}</AppText>
      <View className="flex-1" />
      {props.onPress === null ? null : (
        <SymbolView
          name={props.open ? "chevron.up" : "chevron.down"}
          size={13}
          tintColorClassName="accent-icon-muted"
        />
      )}
    </Pressable>
  );
}
