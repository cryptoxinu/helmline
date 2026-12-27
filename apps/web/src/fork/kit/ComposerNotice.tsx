// One line on top of the message box: what the thread waits for, and one thing to do about it.
import { type ReactNode, useState } from "react";

import { ComposerBanner } from "./composer";
import { Button } from "./settings";

export function ComposerNotice(props: {
  readonly label: string;
  readonly icon: ReactNode;
  readonly title: string;
  readonly detail: string;
  readonly action: string | null;
  readonly onAction: () => Promise<void>;
}) {
  const [isSending, setSending] = useState(false);
  const act = async () => {
    setSending(true);
    await props.onAction();
    setSending(false);
  };
  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root role="region" aria-label={props.label}>
        <ComposerBanner.Row>
          <ComposerBanner.Icon>{props.icon}</ComposerBanner.Icon>
          <ComposerBanner.Content>
            <span className="flex min-w-0 flex-wrap gap-x-2 whitespace-normal">
              <span className="font-medium">{props.title}</span>
              <span className="text-muted-foreground">{props.detail}</span>
            </span>
          </ComposerBanner.Content>
          {props.action === null ? null : (
            <ComposerBanner.Actions className="flex-nowrap">
              <Button type="button" size="xs" disabled={isSending} onClick={() => void act()}>
                {props.action}
              </Button>
            </ComposerBanner.Actions>
          )}
        </ComposerBanner.Row>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}
