// On top of the message box: the turn was cut off, when it goes on by itself, and Stop.
import { waitWords } from "@t3tools/fork-core/connection";
import { ClockIcon } from "lucide-react";

import { type ScopedThreadRef, useWaiting } from "../adapters/waiting";
import { ComposerNotice } from "../kit/ComposerNotice";

export function WaitBar({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { at, now, stop } = useWaiting(threadRef);
  return at === null ? null : <WaitBarView at={at} now={now} onStop={stop} />;
}

export function WaitBarView(props: {
  readonly at: number;
  readonly now: number;
  readonly onStop: () => Promise<void>;
}) {
  const words = waitWords(props.at, props.now);
  return <ComposerNotice label="Waiting" icon={<ClockIcon />} {...words} onAction={props.onStop} />;
}
