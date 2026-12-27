import { resolveComposerDispatchMode } from "@t3tools/client-runtime/state/composer-dispatch";
import {
  CommandId,
  EnvironmentId,
  MessageId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { resolveComposerSendPresentation } from "../../features/threads/composerSendPresentation";
import {
  decodeQueuedThreadMessage,
  encodeQueuedThreadMessage,
} from "../../state/thread-outbox-model";
import { followUpMode, modeFor, steerTarget, turnUnderWay } from "./followUp";

const run = RunId.make("run-a");
const EITHER = [true, false];

it("sends what the button says, for every state of the turn", () => {
  for (const isBusy of EITHER)
    for (const canSteer of EITHER)
      for (const behavior of ["queue", "steer"] as const) {
        const button = resolveComposerSendPresentation({
          editingQueuedMessage: false,
          running: isBusy,
          canSteer,
          followUpBehavior: behavior,
          deliveryDeferred: false,
        });
        const action = resolveComposerDispatchMode({
          ...turnUnderWay({ isBusy, canSteer, isRedirect: false }),
          alternateModifier: false,
          activeTurnDefault: behavior,
        });
        expect(followUpMode(action, false), JSON.stringify({ isBusy, canSteer, behavior })).toBe(
          button.action,
        );
      }
});

it("keeps Steer while a turn starts, and queues everything else", () => {
  expect(followUpMode("steer", true)).toBe("steer");
  expect(followUpMode("auto", true)).toBe("queue");
  expect(followUpMode("auto", false)).toBeNull();
});

it("answers an approval as a plain send when its turn takes no Steer", () => {
  expect(turnUnderWay({ isBusy: true, canSteer: false, isRedirect: true }).running).toBe(false);
  expect(turnUnderWay({ isBusy: true, canSteer: true, isRedirect: true }).running).toBe(true);
});

it("names the turn for a Steer and for nothing else", () => {
  expect(steerTarget("steer", run)).toEqual({ steerRunId: run });
  expect(steerTarget("queue", run)).toEqual({});
  expect(steerTarget("steer", null)).toEqual({});
});

const steer = { dispatchMode: "steer", steerRunId: run } as const;

it("steers the turn it was written for, however many messages do", () => {
  expect(modeFor(steer, "run-a")).toEqual(steer);
  expect(modeFor(steer, "run-a")).toEqual(steer);
});

it("waits for a turn of its own once that one is over, whatever runs by then", () => {
  expect(modeFor(steer, "run-b")).toEqual({ dispatchMode: "queue" });
  expect(modeFor(steer, null)).toEqual({ dispatchMode: "queue" });
});

it("leaves every other message as it was", () => {
  expect(modeFor({}, "run-b")).toEqual({ dispatchMode: "start" });
  expect(modeFor({ dispatchMode: "queue" }, "run-b")).toEqual({ dispatchMode: "queue" });
});

it("still knows its turn after the app was closed", () => {
  const message = {
    environmentId: EnvironmentId.make("mac"),
    threadId: ThreadId.make("thread"),
    messageId: MessageId.make("message"),
    commandId: CommandId.make("command"),
    text: "Also check the login page",
    attachments: [],
    createdAt: "2026-06-01T00:00:00.000Z",
    ...steer,
  };
  const stored: unknown = JSON.parse(JSON.stringify(encodeQueuedThreadMessage(message)));
  expect(decodeQueuedThreadMessage(stored)).toMatchObject(steer);
});

it("does not steer with a message that an older app stored without a turn", () => {
  expect(modeFor({ dispatchMode: "steer" }, "run-b")).toEqual({ dispatchMode: "queue" });
  expect(modeFor({ dispatchMode: "steer" }, null)).toEqual({ dispatchMode: "queue" });
});
