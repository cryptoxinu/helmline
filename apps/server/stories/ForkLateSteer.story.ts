import { describe, it } from "@effect/vitest";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import { Provider, Story, Thread } from "../testkit/story/Story.ts";

/** A Steer as the phone sends it: for the thread's first run, whatever runs by now. */
const steerFirstRun = (t: ThreadId, text: string): ReturnType<typeof Thread.send> => ({
  _tag: "CommandBuilder",
  label: `steer the first run "${text}"`,
  threadId: t,
  build: (ctx, threadId) =>
    Effect.map(ctx.orchestrator.getThreadProjection(threadId), ({ runs }) => ({
      type: "message.dispatch" as const,
      commandId: ctx.nextCommandId("late-steer"),
      threadId,
      messageId: ctx.nextMessageId("late-steer"),
      text,
      attachments: [],
      createdBy: "user" as const,
      creationSource: "mobile" as const,
      explicitQueue: true as const,
      dispatchMode: { type: "steer_active" as const, targetRunId: runs[0]!.id },
    })).pipe(Effect.orDie),
});

describe("Spec: a Steer from the phone", () => {
  const story = Story.make({ name: "fork-late-steer" });

  it.effect("each of a burst joins the run it was written for", () => {
    const t = Thread.ref("steer-burst");
    return story(
      Story.runningTurn(t, "fix the build"),
      Story.when(steerFirstRun(t, "also the tests")),
      Story.call(Provider.steerTurn, { threadId: t, text: /also the tests/ }),
      Story.succeed(Provider.steerTurn),
      Story.when(steerFirstRun(t, "and the docs")),
      Story.call(Provider.steerTurn, { threadId: t, text: /and the docs/ }),
      Story.succeed(Provider.steerTurn),
      Story.runs(t, ["running"]),
    );
  });

  it.effect("waits for its own turn when another run took over", () => {
    const t = Thread.ref("steer-too-late");
    return story(
      Story.runningTurn(t, "fix the build"),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.send(t, "write the release notes")),
      Story.turnStarts(t, /write the release notes/),
      Story.when(steerFirstRun(t, "use the other compiler")),
      Story.runs(t, ["completed", "running", "queued"]),
      Story.emit(Provider.turnCompleted(t)),
      Story.turnStarts(t, /use the other compiler/),
    );
  });

  it.effect("is queued, not refused, when a Stop landed just before it", () => {
    const t = Thread.ref("steer-after-stop");
    return story(
      Story.runningTurn(t, "fix the build"),
      Story.when(Thread.stop(t)),
      Story.call(Provider.interruptTurn, { threadId: t }),
      Story.when(steerFirstRun(t, "use the other compiler")),
      Story.runs(t, ["running", "queued"]),
      Story.succeed(Provider.interruptTurn),
      Story.emit(Provider.turnInterrupted(t)),
      Story.turnStarts(t, /use the other compiler/),
      Story.runs(t, ["interrupted", "running"]),
    );
  });

  it.effect("starts a turn when the Stop is already done", () => {
    const t = Thread.ref("steer-after-stopped");
    return story(
      Story.runningTurn(t, "fix the build"),
      Story.when(Thread.stop(t)),
      Story.turnInterrupts(t),
      Story.when(steerFirstRun(t, "use the other compiler")),
      Story.turnStarts(t, /use the other compiler/),
      Story.runs(t, ["interrupted", "running"]),
    );
  });
});
