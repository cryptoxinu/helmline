// On top of the message box: every account of the company is at its limit, and one tap goes on elsewhere.
import { noticeWords } from "@t3tools/fork-core/limits";

import { type Thread, useLimitOffer } from "../adapters/limitOffer";
import { ComposerNotice } from "../kit/ComposerNotice";
import { LIMIT_ICON } from "../kit/composer";

export function LimitBar({ thread }: { readonly thread: Thread }) {
  const { offer, now, accept } = useLimitOffer(thread);
  if (offer === null) return null;
  return <ComposerNotice icon={LIMIT_ICON} {...noticeWords(offer, now)} onAction={accept} />;
}
