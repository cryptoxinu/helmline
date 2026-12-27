// Finds what is new in the threads and tells every phone that wants to know.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import { isResult, type Moment, noteFor, type Phone, wants } from "./contract.ts";
import type { PushPort } from "./port.ts";

/** A message that did not get to Apple goes again this often, */
const AGAIN_AFTER_MS = 30_000;
/** and this often once the Mac has been offline for longer. */
const LATER_AGAIN_AFTER_MS = 5 * 60_000;
/** A late buzz about an old result is worse than none. A question counts until it is answered. */
const GIVE_UP_AFTER_MS = 10 * 60_000;
/** The store tells a result for ten minutes; put away and taken back, it stays said for longer. */
const STAYS_SAID_MS = 60 * 60_000;

interface Message {
  readonly phone: Phone;
  readonly moment: Moment;
  readonly triedAt: number;
  readonly since: number;
}

const isDue = ({ since, triedAt }: Message, now: number): boolean =>
  now - triedAt >= (now - since < GIVE_UP_AFTER_MS ? AGAIN_AFTER_MS : LATER_AGAIN_AFTER_MS);

/** @returns one look at the threads; the first one only learns what the threads already say */
export function makeWatch(port: PushPort) {
  const takeChange = port.makeTakeChange();
  let told: ReadonlySet<string> | null = null;
  /** Something changed that no look has read yet: it failed, or is under way. */
  let isOwed = false;
  /** Results of the last look. One counts when it is still there at the next. */
  let fresh: ReadonlySet<string> = new Set();
  let unsent: ReadonlyArray<Message> = [];
  /** Results that were told, and when they were last there. */
  const said = new Map<string, number>();

  const tell = Effect.fnUntraced(function* ({ phone, moment }: Message) {
    const answer = yield* port.send(phone, noteFor(moment));
    if (answer === "gone") yield* port.forget(phone);
  });

  /** @returns the message when it has to go again */
  const attempt = (message: Message) =>
    tell(message).pipe(
      Effect.as([]),
      Effect.catchCause((cause) =>
        Effect.logWarning("a phone could not be told", { phone: message.phone.name, cause }).pipe(
          Effect.as([message]),
        ),
      ),
    );

  return Effect.fnUntraced(function* () {
    if (yield* takeChange) isOwed = true;
    const now = yield* Clock.currentTimeMillis;
    const isTimeAgain = unsent.some((message) => isDue(message, now));
    if (!isOwed && fresh.size === 0 && !isTimeAgain) return;
    // Also with no phone yet: the first question after one joins has to be news.
    const phones = yield* port.phones;
    const moments = yield* port.moments;
    isOwed = false;
    const current = new Set(moments.map(({ id }) => id));
    const known =
      told ?? new Set(moments.filter(({ kind }) => kind !== "notice").map(({ id }) => id));
    for (const [id, at] of said) if (now - at >= STAYS_SAID_MS) said.delete(id);
    const unsaid = moments.filter(({ id }) => !known.has(id) && !said.has(id));
    const due = unsaid.filter((moment) => !isResult(moment) || fresh.has(moment.id));
    fresh = new Set(unsaid.filter((moment) => !due.includes(moment)).map(({ id }) => id));
    told = new Set([...current].filter((id) => !fresh.has(id)));
    for (const moment of moments)
      if (isResult(moment) && !fresh.has(moment.id)) said.set(moment.id, now);
    const news = phones.flatMap((phone) =>
      due
        .filter((moment) => wants(phone, moment))
        .map((moment) => ({ phone, moment, triedAt: now, since: now })),
    );
    // The phone may have another address by now, and an answered question needs no buzz, nor does a result once those are off.
    const waiting = unsent.flatMap((message) => {
      const phone = phones.find(({ id }) => id === message.phone.id);
      if (phone === undefined || !wants(phone, message.moment)) return [];
      const isOld = isResult(message.moment) && now - message.since >= GIVE_UP_AFTER_MS;
      const isOver = isOld || !current.has(message.moment.id);
      return isOver ? [] : [{ ...message, phone }];
    });
    const again = waiting
      .filter((message) => isDue(message, now))
      .map((message) => ({ ...message, triedAt: now }));
    const failed = yield* Effect.forEach([...news, ...again], attempt, { concurrency: 4 });
    unsent = [...waiting.filter((message) => !isDue(message, now)), ...failed.flat()];
  });
}
