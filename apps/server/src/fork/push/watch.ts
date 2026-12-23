// Finds what is new in the threads and tells every phone that wants to know.
import * as Effect from "effect/Effect";
import { isResult, type Moment, noteFor, type Phone, wants } from "./contract.ts";
import type { PushPort } from "./port.ts";

/** @returns one look at the threads; the first one only learns what is already there */
export function makeWatch(port: PushPort) {
  const takeChange = port.makeTakeChange();
  let told: ReadonlySet<string> | null = null;
  /** Results of the last look. One counts when it is still there at the next. */
  let fresh: ReadonlySet<string> = new Set();

  const tell = Effect.fnUntraced(function* (phone: Phone, moment: Moment) {
    const answer = yield* port.send(phone, noteFor(moment));
    if (answer === "gone") yield* port.forget(phone);
  });

  return Effect.fnUntraced(function* () {
    const hasChanged = yield* takeChange;
    if (!hasChanged && fresh.size === 0) return;
    // Also with no phone yet: the first question after one joins has to be news.
    const phones = yield* port.phones;
    const moments = yield* port.moments;
    const known = told;
    if (known === null) {
      told = new Set(moments.map(({ id }) => id));
      return;
    }
    const unsaid = moments.filter(({ id }) => !known.has(id));
    const due = unsaid.filter((moment) => !isResult(moment) || fresh.has(moment.id));
    fresh = new Set(unsaid.filter((moment) => !due.includes(moment)).map(({ id }) => id));
    // Said once, whatever Apple answers: a late buzz about something old is worse than none.
    told = new Set(moments.map(({ id }) => id).filter((id) => !fresh.has(id)));
    const messages = phones.flatMap((phone) =>
      due.filter((moment) => wants(phone, moment)).map((moment) => ({ phone, moment })),
    );
    yield* Effect.forEach(
      messages,
      ({ phone, moment }) =>
        tell(phone, moment).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("a phone could not be told", { phone: phone.name, cause }),
          ),
        ),
      { concurrency: 4, discard: true },
    );
  });
}
