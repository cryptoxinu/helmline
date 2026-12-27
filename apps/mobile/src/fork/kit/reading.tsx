// For reading a text.
import { View } from "react-native";

import { AppText } from "../../components/ui/AppText";
import { useMarkdownPreviewStyles } from "../../features/files/FileMarkdownPreview";
import { SelectableMarkdownText } from "../../native/SelectableMarkdownText";

export function Markdown({ text }: { readonly text: string }) {
  const { nativeTextStyle } = useMarkdownPreviewStyles();
  return <SelectableMarkdownText markdown={text} textStyle={nativeTextStyle} />;
}

const LOOK = {
  same: "border-transparent",
  added: "border-emerald-500 bg-emerald-500/10",
  removed: "border-danger-border bg-danger/15",
} as const;
const SPOKEN = { same: "", added: "Added: ", removed: "Removed: " } as const;

/** One line of a text that changed, marked at its edge and for VoiceOver. */
export function ChangedLine(props: {
  readonly kind: keyof typeof LOOK;
  readonly text: string;
  readonly isHeading: boolean;
}) {
  const { kind, text, isHeading } = props;
  return (
    <View className={`border-l-2 px-3 py-0.5 ${LOOK[kind]}`}>
      <AppText
        accessibilityLabel={`${SPOKEN[kind]}${text}`}
        className={`text-base ${isHeading ? "font-t3-semibold" : ""} ${kind === "removed" ? "text-foreground-muted line-through" : ""}`}
      >
        {text}
      </AppText>
    </View>
  );
}
