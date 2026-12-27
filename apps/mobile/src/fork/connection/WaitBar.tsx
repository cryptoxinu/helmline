// On top of the message box: the turn was cut off, when it goes on by itself, and Stop.
import { waitWords } from "@t3tools/fork-core/connection";

import { type Thread, useWaiting } from "../adapters/waiting";
import { ComposerNotice } from "../kit/ComposerNotice";
import { WAIT_ICON } from "../kit/composer";

export function WaitBar({ thread }: { readonly thread: Thread }) {
  const { at, now, stop } = useWaiting(thread);
  return at === null ? null : (
    <ComposerNotice icon={WAIT_ICON} {...waitWords(at, now)} onAction={stop} />
  );
}
