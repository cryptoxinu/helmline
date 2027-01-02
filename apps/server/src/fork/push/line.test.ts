import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type { Moment, Phone } from "./contract.ts";
import { withoutThoseInLine } from "./line.ts";
import { makeWatch } from "./watch.ts";

const PHONE: Phone = {
  id: "p1",
  name: "Phone",
  token: "aa",
  app: "com.example.helmline",
  sandbox: false,
  results: false,
  card: null,
};
const limited = (threadId: string): Moment => ({
  id: threadId,
  kind: "limited",
  threadId,
  title: threadId,
});

it.effect("a thread in line for another account buzzes only when it leaves the line unmoved", () =>
  Effect.gen(function* () {
    const inLine = new Set<string>();
    const said: Array<string> = [];
    let moments: ReadonlyArray<Moment> = [];
    let hasChanged = true;
    const port = {
      makeTakeChange: () =>
        Effect.sync(() => {
          const answer = hasChanged;
          hasChanged = false;
          return answer;
        }),
      phones: Effect.succeed([PHONE]),
      moments: Effect.sync(() => moments),
      send: (_: Phone, { id }: { readonly id: string }) =>
        Effect.sync(() => {
          said.push(id);
          return "sent" as const;
        }),
      card: Effect.never,
      showCard: () => Effect.never,
      forget: () => Effect.void,
    };
    const look = makeWatch(withoutThoseInLine(port, inLine));
    const lookTwice = Effect.repeat(look(), { times: 1 });
    yield* look();

    moments = [limited("moves"), limited("stays"), limited("no account")];
    hasChanged = true;
    inLine.add("moves").add("stays");
    yield* lookTwice;
    assert.deepEqual(said, ["no account"]);

    // One moved, for the other there is no account left. Nothing happened in the thread itself.
    moments = [limited("stays"), limited("no account")];
    inLine.clear();
    yield* lookTwice;
    yield* lookTwice;
    assert.deepEqual(said, ["no account", "stays"]);
  }),
);
