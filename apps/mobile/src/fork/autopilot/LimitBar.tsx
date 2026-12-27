// On top of the message box: every account of the company is at its limit, and one tap goes on elsewhere.
import { noticeWords } from "@t3tools/fork-core/limits";
import { useState } from "react";
import { View } from "react-native";

import { type Thread, useLimitOffer } from "../adapters/limitOffer";
import { Button } from "../kit/Button";
import { Text } from "../kit/Card";
import { ComposerCard, LIMIT_ICON } from "../kit/composer";

export function LimitBar({ thread }: { readonly thread: Thread }) {
  const { offer, now, accept } = useLimitOffer(thread);
  const [isSending, setSending] = useState(false);
  if (offer === null) return null;
  const { title, detail, action } = noticeWords(offer, now);
  const go = async () => {
    setSending(true);
    await accept();
    setSending(false);
  };
  return (
    <ComposerCard icon={LIMIT_ICON}>
      <View accessible className="min-h-11 min-w-28 flex-1 justify-center">
        <Text className="text-sm font-t3-semibold">{title}</Text>
        <Text className="text-xs text-foreground-muted">{detail}</Text>
      </View>
      {action === null ? null : (
        <Button size="compact" label={action} disabled={isSending} onPress={() => void go()} />
      )}
    </ComposerCard>
  );
}
