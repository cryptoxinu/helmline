import { isOrchestrationV2WorkActive } from "@t3tools/contracts/orchestrationV2";
import type {
  OrchestrationV2ProviderThread,
  OrchestrationV2ProviderTurn,
  OrchestrationV2Subagent,
} from "@t3tools/contracts/orchestrationV2";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

type StopInput = Parameters<
  NonNullable<ProviderAdapter.ProviderAdapterV2SessionRuntime["stopSubagent"]>
>[0];

interface Session {
  readonly children: Iterable<{
    readonly task: OrchestrationV2Subagent;
    readonly providerThread: OrchestrationV2ProviderThread;
  }>;
  readonly turns: Iterable<{
    readonly providerThread: Pick<OrchestrationV2ProviderThread, "id">;
    readonly providerTurnId: OrchestrationV2ProviderTurn["id"];
  }>;
  readonly interrupt: ProviderAdapter.ProviderAdapterV2SessionRuntime["interruptTurn"];
}

/** Stops one child, and what that child started, while the agent and its other children go on. */
export const stopChild = Effect.fn("fork.children.stopChild")(function* (
  input: StopInput,
  { children, turns, interrupt }: Session,
) {
  const refuse = (detail: string) =>
    new ProviderAdapter.ProviderAdapterProtocolError({
      driver: input.providerThread.driver,
      detail,
    });
  const child = Array.from(children).find(
    ({ task }) =>
      task.nativeTaskRef?.nativeId === input.nativeTaskId &&
      task.threadId === input.providerThread.appThreadId,
  );
  if (child === undefined) return yield* refuse("This session does not run that subagent.");
  const { startedAt, status } = child.task;
  if (!isOrchestrationV2WorkActive(status)) return;
  // A late Stop must not end work the child was given afterwards.
  if (
    input.requestedAt !== undefined &&
    startedAt !== null &&
    DateTime.isGreaterThan(startedAt, input.requestedAt)
  )
    return;
  const turn = Array.from(turns).find(
    ({ providerThread }) => providerThread.id === child.providerThread.id,
  );
  if (turn === undefined) return yield* refuse("The subagent has not started yet. Try again.");
  yield* interrupt({
    providerThread: child.providerThread,
    providerTurnId: turn.providerTurnId,
    requestRuntimeRestart: true,
  });
});
