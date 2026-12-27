// A card on top of the message box: what the thread waits for, and one thing to do about it.
import { type ComponentProps, useState } from "react";
import { View } from "react-native";

import { Button } from "./Button";
import { Text } from "./Card";
import { ComposerCard } from "./composer";

export function ComposerNotice(props: {
  readonly icon: ComponentProps<typeof ComposerCard>["icon"];
  readonly title: string;
  readonly detail: string;
  readonly action: string | null;
  readonly onAction: () => Promise<unknown>;
}) {
  const [isSending, setSending] = useState(false);
  const act = async () => {
    setSending(true);
    await props.onAction();
    setSending(false);
  };
  return (
    <ComposerCard icon={props.icon}>
      <View accessible className="min-h-11 min-w-28 flex-1 justify-center">
        <Text className="text-sm font-t3-semibold">{props.title}</Text>
        <Text className="text-xs text-foreground-muted">{props.detail}</Text>
      </View>
      {props.action === null ? null : (
        <Button
          size="compact"
          label={props.action}
          disabled={isSending}
          onPress={() => void act()}
        />
      )}
    </ComposerCard>
  );
}
