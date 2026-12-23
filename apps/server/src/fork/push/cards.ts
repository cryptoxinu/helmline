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
  readonly text: string;
  readonly at: number;
  /** Since when nothing is under way. */
  readonly idleSince: number | null;
  /** Taken off the Lock Screen, or no longer there. The phone says so later. */
  readonly over: boolean;
}

/** What to do with one phone's card: show this one, take it away, or leave it. */
export function nextStep(card: Card, shown: Shown | undefined, now: number): Card | "end" | "keep" {
  if (shown?.over === true) return "keep";
  if (card.activeCount === 0) {
    if (shown === undefined) return "end";
    if (shown.idleSince !== null && now - shown.idleSince >= LEAVES_AFTER_MS) return "end";
  }
  if (shown === undefined || shown.text !== textOf(card)) return card;
  return card.activeCount > 0 && now - shown.at >= SAY_AGAIN_MS ? card : "keep";
}

/** @returns one look at the threads and the cards */
export function makeCards(port: PushPort) {
  const takeChange = port.makeTakeChange();
  const cards = new Map<string, Shown>();
  let lookedAt = 0;

  const show = Effect.fnUntraced(function* (phone: Phone, address: string, card: Card) {
    const now = yield* Clock.currentTimeMillis;
    const shown = cards.get(address);
    const step = nextStep(card, shown, now);
    if (step === "keep") return;
    const isEnd = step === "end";
    const answer = yield* port.showCard(phone, isEnd ? null : step);
    cards.set(address, {
      text: textOf(card),
      at: now,
      idleSince: card.activeCount > 0 ? null : (shown?.idleSince ?? now),
      over: isEnd || answer === "gone",
    });
  });

  return Effect.fnUntraced(function* () {
    const hasChanged = yield* takeChange;
    const now = yield* Clock.currentTimeMillis;
    if (!hasChanged && now - lookedAt < LOOKS_AGAIN_MS) return;
    lookedAt = now;
    const phones = (yield* port.phones).filter(({ card }) => card !== undefined);
    const addresses = new Set(phones.map(({ card }) => card));
    for (const address of cards.keys()) if (!addresses.has(address)) cards.delete(address);
    if (phones.length === 0) return;
    const card = yield* port.card;
    yield* Effect.forEach(
      phones,
      (phone) =>
        show(phone, phone.card ?? "", card).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("a card could not be changed", { phone: phone.name, cause }),
          ),
        ),
      { concurrency: 4, discard: true },
    );
  });
}
