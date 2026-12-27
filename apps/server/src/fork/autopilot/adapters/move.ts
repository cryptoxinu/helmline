// What upstream's orchestrator asks, under the lock of the thread, when autopilot moves one.
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type {
  OrchestrationV2AppThread,
  OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import type { ProviderAdapterRegistryV2 } from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import type { ServerSettingsService } from "../../../serverSettings.ts";

/** A person settled, snoozed or moved the thread, or cancelled its resuming, since it was chosen. */
export const wasSetAside = (
  thread: OrchestrationV2AppThread,
  stopped: OrchestrationV2Run,
  now: DateTime.Utc,
): boolean =>
  thread.settledOverride === "settled" ||
  thread.providerInstanceId !== stopped.providerInstanceId ||
  (thread.limitRecovery?.runId === stopped.id && !thread.limitRecovery.autoResume) ||
  DateTime.isGreaterThan(thread.snoozedUntil ?? stopped.requestedAt, now);

/** Whether a thread may go by itself between these two accounts, as the person has it now. */
export const mayGo = Effect.fnUntraced(
  function* (
    settings: ServerSettingsService["Service"],
    adapters: ProviderAdapterRegistryV2["Service"],
    stopped: OrchestrationV2Run,
    to: ModelSelection,
  ) {
    const from = yield* adapters.get(stopped.providerInstanceId);
    const { driver } = yield* adapters.get(to.instanceId);
    const { switchAccountsAtLimit, switchProvidersAtLimit } = yield* settings.getSettings;
    return from.driver === driver ? switchAccountsAtLimit : switchProvidersAtLimit;
  },
  Effect.orElseSucceed(() => false),
);

/**
 * The messages that wait for the account the thread leaves, now for the one it goes to. Otherwise
 * they would wait there until the refill. One for another model stays: nobody chose a new one for it.
 */
export const queueAfterMove = (
  runs: ReadonlyArray<OrchestrationV2Run>,
  stopped: OrchestrationV2Run,
  to: ModelSelection,
): ReadonlyArray<OrchestrationV2Run> =>
  runs
    .filter(
      ({ status, modelSelection: { instanceId, model } }) =>
        status === "queued" &&
        instanceId === stopped.providerInstanceId &&
        model === stopped.modelSelection.model,
    )
    .map((run) => ({
      ...run,
      providerInstanceId: to.instanceId,
      modelSelection:
        to.model === run.modelSelection.model
          ? { ...run.modelSelection, instanceId: to.instanceId }
          : to,
    }));
