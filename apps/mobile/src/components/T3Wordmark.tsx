import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function T3Wordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const aspectRatio = 94.3941 / 56.96;
  return (
    <Svg
      accessibilityLabel="Helmline"
      height={props.height}
      width={props.height * aspectRatio}
      viewBox="15.5309 37 94.3941 56.96"
    >
      <ThemedPath
        d="M15.53 44A7 7 0 0 1 29.53 44V86.96A7 7 0 0 1 15.53 86.96ZM95.92 44A7 7 0 0 1 109.92 44V86.96A7 7 0 0 1 95.92 86.96ZM22.53 68C52.77 68 72.68 50 102.92 50V63C72.68 63 52.77 81 22.53 81Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
}
