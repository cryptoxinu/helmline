// Finds what is new in the threads and tells every phone that wants to know.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import { isResult, type Moment, noteFor, type Phone, wants } from "./contract.ts";
import type { PushPort } from "./port.ts";

/** A message that did not get to Apple goes again this often, */
const AGAIN_AFTER_MS = 30_000;
/** and for this long: a late buzz about something old is worse than none. */
const GIVE_UP_AFTER_MS = 10 * 60_000;

/** A notice ends when it is no longer true. */
const untilWhen = ({ kind }: Moment, now: number) =>
  kind === "notice" ? Number.POSITIVE_INFINITY : now + GIVE_UP_AFTER_MS;

interface Message {
  readonly phone: Phone;
  readonly moment: Moment;
  readonly triedAt: number;
  readonly until: number;
}

/** @returns one look at the threads; the first one only learns what the threads already say */
export function makeWatch(port: PushPort) {
  const takeChange = port.makeTakeChange();
  let told: ReadonlySet<string> | null = null;
  /** Something changed that no look has read yet: it failed, or is under way. */
  let isOwed = false;
  /** Results of the last look. One counts when it is still there at the next. */
  let fresh: ReadonlySet<string> = new Set();
  let unsent: ReadonlyArray<Message> = [];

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
    const isTimeAgain = unsent.some(({ triedAt }) => now - triedAt >= AGAIN_AFTER_MS);
    if (!isOwed && fresh.size === 0 && !isTimeAgain) return;
    // Also with no phone yet: the first question after one joins has to be news.
    const phones = yield* port.phones;
    const moments = yield* port.moments;
    isOwed = false;
    const current = new Set(moments.map(({ id }) => id));
    const known =
      told ?? new Set(moments.filter(({ kind }) => kind !== "notice").map(({ id }) => id));
    const unsaid = moments.filter(({ id }) => !known.has(id));
    const due = unsaid.filter((moment) => !isResult(moment) || fresh.has(moment.id));
    fresh = new Set(unsaid.filter((moment) => !due.includes(moment)).map(({ id }) => id));
    told = new Set([...current].filter((id) => !fresh.has(id)));
    const news = phones.flatMap((phone) =>
      due
        .filter((moment) => wants(phone, moment))
        .map((moment) => ({ phone, moment, triedAt: now, until: untilWhen(moment, now) })),
    );
    // The phone may have another address by now, and an answered question needs no buzz, nor does a result once those are off.
    const waiting = unsent.flatMap((message) => {
      const phone = phones.find(({ id }) => id === message.phone.id);
      if (phone === undefined || !wants(phone, message.moment)) return [];
      const isOver = now >= message.until || !current.has(message.moment.id);
      return isOver ? [] : [{ ...message, phone }];
    });
    const isDue = ({ triedAt }: Message) => now - triedAt >= AGAIN_AFTER_MS;
    const again = waiting.filter(isDue).map((message) => ({ ...message, triedAt: now }));
    const failed = yield* Effect.forEach([...news, ...again], attempt, { concurrency: 4 });
    unsent = [...waiting.filter((message) => !isDue(message)), ...failed.flat()];
  });
}
