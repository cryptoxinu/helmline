// Keeps the tries of turns that lost their connection until the network is back.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import { LONGEST_OUTAGE_MS, PUT_OFF_MS } from "./contract.ts";
import type { ConnectionPort } from "./port.ts";

/** Well within the time a try is put off, so that none comes due between two looks. */
const LOOK_EVERY_MS = 20 * 1000;

/** @returns one look; it asks the network only while a try is due */
export function makeWatch(port: ConnectionPort) {
  let nextLook = 0;
  return Effect.fnUntraced(function* () {
    const now = yield* Clock.currentTimeMillis;
    if (now < nextLook) return;
    nextLook = now + LOOK_EVERY_MS;
    if (!(yield* port.isTryDue(PUT_OFF_MS, LONGEST_OUTAGE_MS))) return;
    if (yield* port.isOnline) return;
    yield* port.putOff(PUT_OFF_MS, LONGEST_OUTAGE_MS);
  });
}
