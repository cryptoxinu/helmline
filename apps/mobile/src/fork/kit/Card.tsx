import type { ReactNode } from "react";
import { View } from "react-native";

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
