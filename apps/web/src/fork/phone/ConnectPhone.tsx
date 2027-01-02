// Settings: the code that connects a phone, one click away, with the way to its scanner beside it.
import { useRef, useState } from "react";

import { pastTime } from "@t3tools/fork-core/threads";
import { useMinute } from "../adapters/accounts";
import { useOpenSharing } from "../adapters/navigation";
import {
  type PairedPhone,
  type PairingCode,
  type PhonePairing,
  useHasPassed,
  usePhonePairing,
} from "../adapters/phonePairing";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../kit/dialog";
import { QrCode } from "../kit/QrCode";
import { Button, SettingsRow, SettingsSection } from "../kit/settings";

type State =
  | { readonly is: "closed" | "making" | "failed" }
  /** `known` are the phones that were there before this code. */
  | { readonly is: "shown"; readonly code: PairingCode; readonly known: ReadonlySet<string> };

const NEEDS = {
  tailscale: "Turn on Tailscale on the iPhone.",
  sameNetwork: "Put the iPhone on the same Wi-Fi as this Mac.",
  vpn: "Put the iPhone on the same VPN as this Mac.",
} as const;

function Steps(props: { readonly need: string }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-sm text-foreground">
      <li>{props.need}</li>
      <li>
        In Helmline on the iPhone: <b>Settings → Environments → +</b>
      </li>
      <li>
        Tap <b>Tap to scan</b> and point it at this code.
      </li>
    </ol>
  );
}

function CodeCard(props: { readonly code: PairingCode; readonly onRenew: () => void }) {
  const isOver = useHasPassed(props.code.endsAt);
  if (isOver)
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-sm" role="status">
        This code has expired.
        <Button size="sm" onClick={props.onRenew}>
          Show a new code
        </Button>
      </div>
    );
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="rounded-xl bg-white p-2">
        <QrCode value={props.code.link} size={232} level="M" marginSize={2} title="Pairing code" />
      </div>
      <p className="text-xs text-muted-foreground">Works once, for five minutes.</p>
    </div>
  );
}

/** One code at a time, from the click until the phone is in. */
function useCode({ phones, openCodes, makeCode }: PhonePairing) {
  const [state, setState] = useState<State>({ is: "closed" });
  // Counts what was asked for, so that an answer to an earlier question is not taken for this one.
  const asked = useRef(0);

  const close = () => {
    asked.current += 1;
    setState({ is: "closed" });
  };
  const show = async () => {
    const question = ++asked.current;
    const known = new Set(phones.map(({ id }) => id));
    setState({ is: "making" });
    const code = await makeCode();
    if (question !== asked.current) return;
    setState(code === null ? { is: "failed" } : { is: "shown", code, known });
  };
  // Another phone can come in through another code; this one is still open then.
  const isUsed = state.is === "shown" && !openCodes.has(state.code.id);
  const joined = isUsed ? phones.find(({ id }) => !state.known.has(id)) : undefined;
  return { state, joined, show, close };
}

/** One entry per phone, the connected and the latest first. */
function byDevice(phones: ReadonlyArray<PairedPhone>): ReadonlyArray<PairedPhone> {
  const sorted = [...phones].sort(
    (a, b) =>
      Number(b.isConnected) - Number(a.isConnected) || (b.lastSeen ?? 0) - (a.lastSeen ?? 0),
  );
  const first = new Map<string, PairedPhone>();
  for (const phone of sorted) if (!first.has(phone.device)) first.set(phone.device, phone);
  return [...first.values()];
}

function PhoneLine(props: { readonly phone: PairedPhone; readonly now: number }) {
  const { name, isConnected, lastSeen } = props.phone;
  const seen =
    lastSeen === null ? "Not connected yet" : `Last connected ${pastTime(lastSeen, props.now)}`;
  return (
    <li className="flex items-center gap-2">
      <span
        aria-hidden
        className={`size-1.5 rounded-full ${isConnected ? "bg-success" : "bg-foreground/25"}`}
      />
      <span className="text-foreground">{name}</span>
      <span>{isConnected ? "Connected now" : seen}</span>
    </li>
  );
}

export function ConnectPhoneRow(props: { readonly pairing: PhonePairing }) {
  const { wayIn, isLooking, phones } = props.pairing;
  const { state, joined, show, close } = useCode(props.pairing);
  const openSharing = useOpenSharing();
  const now = useMinute();
  const paired = byDevice(phones);
  const isFirst = paired.length === 0;
  return (
    <SettingsRow
      // Where the search of the settings leads for "iPhone".
      id="mobile-app"
      title={isFirst ? "Connect your iPhone" : "Your phones"}
      description={isFirst ? "Shows a code for the iPhone app to scan." : null}
      status={
        isFirst ? null : (
          <ul className="space-y-1">
            {paired.map((phone) => (
              <PhoneLine key={phone.device} phone={phone} now={now} />
            ))}
          </ul>
        )
      }
      control={
        isLooking || wayIn !== null ? (
          <Button size="sm" disabled={isLooking} onClick={() => void show()}>
            {isFirst ? "Connect iPhone" : "Connect another phone"}
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={openSharing}>
            Turn on Tailscale HTTPS
          </Button>
        )
      }
    >
      <Dialog open={state.is !== "closed"} onOpenChange={(open) => open || close()}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {joined === undefined
                ? isFirst
                  ? "Connect your iPhone"
                  : "Connect another phone"
                : `${joined.name} is connected`}
            </DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {joined !== undefined ? (
              <div className="flex items-center justify-between gap-4 text-sm">
                Your threads are on the phone now.
                <Button size="sm" onClick={close}>
                  Done
                </Button>
              </div>
            ) : (
              <>
                {wayIn === null ? null : <Steps need={NEEDS[wayIn]} />}
                {state.is === "making" ? (
                  <p className="py-6 text-center text-sm">One moment…</p>
                ) : null}
                {state.is === "failed" ? (
                  <div className="flex flex-col items-center gap-3 py-6 text-sm" role="alert">
                    Your Mac could not make a code.
                    <Button size="sm" onClick={() => void show()}>
                      Try again
                    </Button>
                  </div>
                ) : null}
                {state.is === "shown" ? (
                  <CodeCard code={state.code} onRenew={() => void show()} />
                ) : null}
              </>
            )}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </SettingsRow>
  );
}

export function ConnectPhone() {
  const pairing = usePhonePairing();
  if (pairing === null) return null;
  return (
    <SettingsSection id="iphone" title="iPhone">
      <ConnectPhoneRow pairing={pairing} />
    </SettingsSection>
  );
}
