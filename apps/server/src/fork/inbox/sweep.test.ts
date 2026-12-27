import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import type { WaitingMessage } from "./contract.ts";
import { InboxError, type InboxPort } from "./port.ts";
import { makeSweep } from "./sweep.ts";

const message = (runId: string, sender = "me"): WaitingMessage => ({
  runId,
  sender,
  isFromPerson: sender === "me",
  at: 0,
  canJoin: true,
});

/** Threads that have been at work since the start, and what happens to each message offered. */
const makeApp = (
  queues: Record<string, WaitingMessage[]>,
  answers: Record<string, "refused" | "no turn"> = {},
) => {
  const joined: string[] = [];
  const offered: string[] = [];
  const port: InboxPort = {
    busyThreads: Effect.sync(() =>
      Object.entries(queues).map(([threadId, waiting]) => ({ threadId, turnSince: 0, waiting })),
    ),
    join: (threadId, runId) =>
      Effect.suspend(() => {
        offered.push(runId);
        if (answers[runId] === "refused") return Effect.fail(new InboxError({ cause: "no" }));
        if (answers[runId] === "no turn") return Effect.succeed(false);
        joined.push(runId);
        queues[threadId] = queues[threadId]!.filter((other) => other.runId !== runId);
        return Effect.succeed(true);
      }),
  };
  return { joined, offered, answers, queues, look: makeSweep(port) };
};

it.effect("joins what is ready and spaces out agents' messages", () =>
  Effect.gen(function* () {
    const app = makeApp({ one: [message("report", "agent"), message("mine")] });
    yield* TestClock.adjust("6 minutes");
    yield* app.look();
    assert.deepEqual(app.joined, ["mine", "report"]);

    app.queues["one"] = [message("next report", "agent")];
    yield* TestClock.adjust("4 minutes");
    yield* app.look();
    assert.lengthOf(app.joined, 2);
    yield* TestClock.adjust("1 minute");
    yield* app.look();
    assert.deepEqual(app.joined, ["mine", "report", "next report"]);
  }),
);

it.effect("the gap between agents' messages outlives an empty queue", () =>
  Effect.gen(function* () {
    const app = makeApp({ one: [message("report", "agent")] });
    yield* TestClock.adjust("10 minutes");
    yield* app.look();
    delete app.queues["one"];
    yield* app.look();
    app.queues["one"] = [message("next report", "agent")];
    yield* TestClock.adjust("4 minutes");
    yield* app.look();
    assert.deepEqual(app.joined, ["report"]);
    yield* TestClock.adjust("1 minute");
    yield* app.look();
    assert.deepEqual(app.joined, ["report", "next report"]);
  }),
);

it.effect("the person's messages do not put off agents' reports", () =>
  Effect.gen(function* () {
    const app = makeApp({ one: [message("mine")] });
    yield* TestClock.adjust("4 minutes");
    yield* app.look();
    app.queues["one"] = [message("report", "agent")];
    yield* TestClock.adjust("1 minute");
    yield* app.look();
    assert.deepEqual(app.joined, ["mine", "report"]);
  }),
);

it.effect("a refused message holds back what follows it, and is offered again", () =>
  Effect.gen(function* () {
    const app = makeApp(
      { one: [message("skill"), message("after it"), message("report", "agent")] },
      { skill: "refused" },
    );
    yield* TestClock.adjust("6 minutes");
    yield* app.look();
    yield* app.look();
    yield* app.look();
    assert.deepEqual(app.offered, ["skill"]);

    delete app.answers["skill"];
    yield* TestClock.adjust("1 minute");
    yield* app.look();
    assert.deepEqual(app.joined, ["skill", "after it", "report"]);
  }),
);

it.effect("a turn that takes nothing is left alone for a minute, other threads are not", () =>
  Effect.gen(function* () {
    const app = makeApp({ one: [message("a")], two: [message("b")] }, { a: "no turn" });
    yield* TestClock.adjust("2 minutes");
    yield* app.look();
    yield* app.look();
    assert.deepEqual(app.offered, ["a", "b"]);
    yield* TestClock.adjust("1 minute");
    yield* app.look();
    assert.deepEqual(app.offered, ["a", "b", "a"]);
  }),
);
