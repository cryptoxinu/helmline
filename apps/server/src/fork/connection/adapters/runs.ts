// The question upstream's continuation asks, on upstream's runs and error items.
import type { OrchestrationV2Run } from "@t3tools/contracts/orchestrationV2";
import { latestRootProviderFailure } from "@t3tools/shared/orchestrationV2ThreadError";
import { waitBeforeNext } from "../contract.ts";
import { isLostConnection } from "./failure.ts";

/** Whether the network cut this turn off, so that it may go on where it stopped. */
export const lostConnection = (
  run: OrchestrationV2Run,
  turnItems: Parameters<typeof latestRootProviderFailure>[1],
): boolean => isLostConnection(latestRootProviderFailure(run, turnItems));

/** A helper's result that never reached its parent; upstream sends that one again itself. */
const isUnreadResult = (run: OrchestrationV2Run, runs: ReadonlyArray<OrchestrationV2Run>) =>
  runs.some((parent) => parent.delegatedCompletion?.delivery?.messageId === run.userMessageId);

/** @returns the wait before the turn goes on, or undefined when it does not */
export const waitToContinue = (
  run: OrchestrationV2Run,
  {
    runs,
    reachedAgent,
  }: {
    readonly runs: ReadonlyArray<OrchestrationV2Run>;
    readonly reachedAgent: boolean;
  },
): number | undefined =>
  !reachedAgent && isUnreadResult(run, runs) ? undefined : waitBeforeNext(run, runs);
