import { EnvironmentSupervisor } from "@t3tools/client-runtime/connection";
import { startThreadTurn } from "@t3tools/client-runtime/operations";
import { CommandId, MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2Command,
} from "@t3tools/contracts/orchestrationV2";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { expect, it } from "vite-plus/test";

type Mode = NonNullable<Parameters<typeof startThreadTurn>[0]["dispatchMode"]>;

/** What reaches the Mac for a message sent in this way. */
const sent = (dispatchMode: Mode, steerRunId?: RunId) =>
  Effect.gen(function* () {
    const commands: OrchestrationV2Command[] = [];
    const session = {
      client: {
        [ORCHESTRATION_V2_WS_METHODS.dispatchCommand]: (command: OrchestrationV2Command) =>
          Effect.sync(() => ({ sequence: commands.push(command) })),
      },
      initialConfig: Effect.succeed({ environment: { capabilities: {} } }),
    };
    const supervisor = {
      target: { environmentId: "mac", label: "Mac" },
      session: yield* SubscriptionRef.make(Option.some(session)),
    };
    yield* startThreadTurn({
      commandId: CommandId.make("command"),
      threadId: ThreadId.make("thread"),
      message: { messageId: MessageId.make("message"), role: "user", text: "Hi", attachments: [] },
      runtimeMode: "full-access",
      interactionMode: "default",
      dispatchMode,
      ...(steerRunId === undefined ? {} : { steerRunId }),
      resendAfterSocketLoss: false,
    }).pipe(
      Effect.provideService(EnvironmentSupervisor.EnvironmentSupervisor, supervisor as never),
      Effect.provideService(
        SecureRandom.SecureRandom,
        SecureRandom.make((size) => new Uint8Array(size)),
      ),
    );
    return commands[0];
  }).pipe(Effect.runPromise);

it("a Steer names its run, and says that it may not join another", async () => {
  const run = RunId.make("run-a");
  const command = await sent("steer", run);
  expect(command).toMatchObject({
    dispatchMode: { type: "steer_active", targetRunId: run },
    explicitQueue: true,
  });
  expect(command).not.toHaveProperty("deliveryIntent");
});

it("a Steer without a run joins what is under way, as before", async () => {
  const command = await sent("steer");
  expect(command).toMatchObject({
    dispatchMode: { type: "start_immediately" },
    deliveryIntent: "steer",
  });
  expect(command).not.toHaveProperty("explicitQueue");
});
