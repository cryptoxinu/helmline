// Keeps the card on each phone's Lock Screen as it is here. The phone puts it there and says where
// Apple finds it; from then on only this Mac changes it, also while the app is closed.
import type { Card } from "@t3tools/fork-core/card";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type { Phone } from "./contract.ts";
import type { PushPort } from "./port.ts";

/** iOS greys the card out after ten minutes without news, so work that goes on is said again. */
const SAY_AGAIN_MS = 8 * 60_000;
/** Work often goes on after a short pause; until then the card shows what ended. */
const LEAVES_AFTER_MS = 5 * 60_000;
/** Also without a change: a phone may have a new card, or the last answer was lost. */
const LOOKS_AGAIN_MS = 60_000;

const textOf = (card: Card) => JSON.stringify(card);

interface Shown {
  /** What this Mac last put on it, or null while it is as the phone made it. */
  readonly text: string | null;
  readonly at: number;
  /** Since when nothing is under way. */
  readonly idleSince: number | null;
  /** Taken off the Lock Screen, or no longer there. The phone makes another when it is time. */
  readonly over: boolean;
}

function nextStep(card: Card, shown: Shown, now: number): "show" | "repeat" | "end" | "keep" {
  if (shown.idleSince !== null) {
    if (now - shown.idleSince >= LEAVES_AFTER_MS) return "end";
    // The phone may know of work that has not arrived here yet.
    if (shown.text === null && card.activities.length === 0) return "keep";
  }
  if (shown.text !== textOf(card)) return "show";
  return card.activeCount > 0 && now - shown.at >= SAY_AGAIN_MS ? "repeat" : "keep";
}

/** @returns one look at the threads and the cards */
export function makeCards(port: PushPort) {
  const takeChange = port.makeTakeChange();
  const cards = new Map<string, Shown>();
  let lookedAt = 0;

  const show = Effect.fnUntraced(function* (phone: Phone, address: string, card: Card) {
    const now = yield* Clock.currentTimeMillis;
    const known = cards.get(address) ?? { text: null, at: now, idleSince: null, over: false };
    const shown = { ...known, idleSince: card.activeCount > 0 ? null : (known.idleSince ?? now) };
    cards.set(address, shown);
    const step = nextStep(card, shown, now);
    if (step === "keep") return;
    const isEnd = step === "end";
    const answer = yield* port.showCard(phone, isEnd ? null : card, step !== "repeat");
    const over = isEnd || answer === "gone";
    cards.set(address, { ...shown, text: textOf(card), at: now, over });
  });

  return Effect.fnUntraced(function* () {
    const hasChanged = yield* takeChange;
    const now = yield* Clock.currentTimeMillis;
    if (!hasChanged && now - lookedAt < LOOKS_AGAIN_MS) return;
    lookedAt = now;
    const shown = (yield* port.phones).flatMap((phone) =>
      phone.card === null ? [] : [{ phone, address: phone.card }],
    );
    const addresses = new Set(shown.map(({ address }) => address));
    for (const address of cards.keys()) if (!addresses.has(address)) cards.delete(address);
    const open = shown.filter(({ address }) => cards.get(address)?.over !== true);
    if (open.length === 0) return;
    const card = yield* port.card;
    yield* Effect.forEach(
      open,
      ({ phone, address }) =>
        show(phone, address, card).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("a card could not be changed", { phone: phone.name, cause }),
          ),
        ),
      { concurrency: 4, discard: true },
    );
  });
}
