// On top of the message box: every account of the company is at its limit, and one click goes on elsewhere.
import { type LimitNotice, noticeWords } from "@t3tools/fork-core/limits";
import { GaugeIcon } from "lucide-react";

import { type ScopedThreadRef, useLimitOffer } from "../adapters/switching";
import { ComposerNotice } from "../kit/ComposerNotice";

export function LimitBar({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { offer, now, accept } = useLimitOffer(threadRef);
  return offer === null ? null : <LimitBarView notice={offer} now={now} onAccept={accept} />;
}

export function LimitBarView(props: {
  readonly notice: LimitNotice;
  readonly now: number;
  readonly onAccept: () => Promise<void>;
}) {
  const words = noticeWords(props.notice, props.now);
  return <ComposerNotice label="Limit" icon={<GaugeIcon />} {...words} onAction={props.onAccept} />;
}
