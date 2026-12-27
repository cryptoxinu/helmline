import { assert, it } from "@effect/vitest";
import { CommandId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import * as EffectOutbox from "../../../orchestration-v2/EffectOutbox.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";

const layer = McpToolkitSupport.makeMcpTestBaseLayer({
  prefix: "connection-",
  name: "connection",
  adapterRegistry: ProviderAdapterRegistry.layerFromAdapters([]),
});
const effect = (
  id: string,
  threadId: string,
  request: EffectOutbox.OrchestrationEffectRequestV2,
) => ({ id, commandId: CommandId.make(id), threadId: ThreadId.make(threadId), request });

it.effect("a helper's result that waits for a try goes on when a newer turn starts", () =>
  Effect.gen(function* () {
    const outbox = yield* EffectOutbox.EffectOutboxV2;
    const claim = Effect.map(outbox.claimNext({ workerId: "test" }), (row) =>
      Option.match(row, { onNone: () => null, onSome: ({ id }) => id }),
    );
    const availableAt = DateTime.add(yield* DateTime.now, { hours: 3 });
    const tryAgain = (id: string, threadId: string) => ({
      ...effect(id, threadId, {
        type: "provider-runtime.continue",
        sourceRunId: RunId.make(id),
      }),
      availableAt,
    });
    yield* outbox.enqueue([tryAgain("try", "one"), tryAgain("other", "two")]);
    const waiting = yield* Effect.forkScoped(
      outbox.awaitRestartContinuations(ThreadId.make("one")),
    );
    assert.isNull(yield* claim);
    const newer = { type: "provider-turn.start", runId: RunId.make("newer") } as const;
    yield* outbox.enqueue([effect("start", "one", newer)]);
    // The worker takes the try first, sees the newer turn and drops it.
    assert.equal(yield* claim, "try");
    yield* outbox.succeed({ effectId: "try", workerId: "test" });
    yield* Fiber.join(waiting);
    assert.equal(yield* claim, "start");
    assert.isNull(yield* claim);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);
