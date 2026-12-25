// For reading a text and choosing from it.
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import { useMarkdownPreviewStyles } from "../../features/files/FileMarkdownPreview";
import { SelectableMarkdownText } from "../../native/SelectableMarkdownText";

export function Markdown({ text }: { readonly text: string }) {
  const { nativeTextStyle } = useMarkdownPreviewStyles();
  return <SelectableMarkdownText markdown={text} textStyle={nativeTextStyle} />;
}

export function CheckRow(props: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  const { label, checked, onChange } = props;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      className="min-h-12 flex-row items-center gap-3 px-4 py-3 active:bg-row-hover"
    >
      <SymbolView
        name={checked ? "checkmark.circle.fill" : "circle"}
        size={22}
        tintColorClassName={checked ? "accent-primary-text" : "accent-icon-muted"}
      />
      <AppText className="flex-1 text-base">{label}</AppText>
    </Pressable>
  );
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
