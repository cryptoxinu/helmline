// On top of the message box: every account of the company is at its limit, and one click goes on elsewhere.
import { type LimitNotice, noticeWords } from "@t3tools/fork-core/limits";
import { GaugeIcon } from "lucide-react";
import { useState } from "react";

import { type ScopedThreadRef, useLimitOffer } from "../adapters/switching";
import { ComposerBanner } from "../kit/composer";
import { Button } from "../kit/settings";

export function LimitBar({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { offer, now, accept } = useLimitOffer(threadRef);
  return offer === null ? null : <LimitBarView notice={offer} now={now} onAccept={accept} />;
}

export function LimitBarView(props: {
  readonly notice: LimitNotice;
  readonly now: number;
  readonly onAccept: () => Promise<void>;
}) {
  const [isSending, setSending] = useState(false);
  const { title, detail, action } = noticeWords(props.notice, props.now);
  const accept = async () => {
    setSending(true);
    await props.onAccept();
    setSending(false);
  };
  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root role="region" aria-label="Limit">
        <ComposerBanner.Row>
          <ComposerBanner.Icon>
            <GaugeIcon />
          </ComposerBanner.Icon>
          <ComposerBanner.Content>
            <span className="flex min-w-0 flex-wrap gap-x-2 whitespace-normal">
              <span className="font-medium">{title}</span>
              <span className="text-muted-foreground">{detail}</span>
            </span>
          </ComposerBanner.Content>
          {action === null ? null : (
            <ComposerBanner.Actions className="flex-nowrap">
              <Button type="button" size="xs" disabled={isSending} onClick={() => void accept()}>
                {action}
              </Button>
            </ComposerBanner.Actions>
          )}
        </ComposerBanner.Row>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}
