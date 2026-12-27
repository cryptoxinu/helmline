// Opens the door while somebody wants it open, and shuts it the moment nobody does.
import { type DoorState, isWanted, LONGEST_MS } from "@t3tools/fork-core/internet";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type { InternetPort } from "./port.ts";

/**
 * While it is open or should be: another app may have joined the address, or Tailscale was
 * restarted. Upstream also serves the address anew at every start, which ends an opening.
 */
const LOOKS_AGAIN_MS = 15_000;

/** @returns one look, which the scheduler repeats every few seconds */
export function makeKeeper(port: InternetPort) {
  /** What was wanted at the last look, and when to look again although that stays the same. */
  let last: { readonly wanted: boolean; readonly againAt: number } | null = null;
  let wasSeenOpen = false;

  /** @returns what is true afterwards; read again, never assumed */
  const settle = Effect.fnUntraced(function* (wanted: boolean) {
    const door = yield* port.door;
    wasSeenOpen = door.isOpen;
    const mayBeOpen = wanted && door.blockedBy === null;
    if (door.isOpen !== mayBeOpen) {
      yield* mayBeOpen ? port.open : port.close;
      const { isOpen } = yield* port.door;
      wasSeenOpen = isOpen;
      if (isOpen !== mayBeOpen) return "failed";
    }
    if (mayBeOpen) return "open";
    return wanted ? (door.blockedBy ?? "failed") : "closed";
  });

  return Effect.fnUntraced(function* () {
    const now = yield* Clock.currentTimeMillis;
    const access = yield* port.access;
    const wanted = isWanted(access, now);
    if (!wanted && access.until !== null) yield* port.save({ until: null });
    if (wanted && access.until !== null && access.until > now + LONGEST_MS)
      yield* port.save({ until: now + LONGEST_MS });
    if (last !== null && last.wanted === wanted && now < last.againAt) return;

    const state = yield* settle(wanted).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("the way in from the internet could not be changed", { cause }).pipe(
          Effect.as<DoorState>("failed"),
        ),
      ),
    );
    const isShut = !wanted && state === "closed";
    last = { wanted, againAt: now + LOOKS_AGAIN_MS };
    // A Tailscale that gives no answer is no news about a door that was never open.
    const isKnownShut = isShut || (!wasSeenOpen && access.state === "closed");
    const says = wanted ? state : isKnownShut ? "closed" : "failed";
    if (says !== access.state) yield* port.save({ state: says });
    // Only now: a save that fails is made again at the next look.
    if (isShut) last = { wanted, againAt: Number.POSITIVE_INFINITY };
  });
}
