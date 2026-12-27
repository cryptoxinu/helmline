import { ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  isLiveSubagentShell,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import * as Effect from "effect/Effect";
import type { ThreadManagementService } from "../../../orchestration-v2/ThreadManagementService.ts";
import { claimOwners } from "./journal.ts";

function busy(shell: OrchestrationV2ThreadShell | null) {
  return (
    shell !== null &&
    (shell.activeRunId !== null ||
      shell.handoffBlocked ||
      isLiveSubagentShell(shell) ||
      (shell.runningSubagentCount ?? 0) > 0)
  );
}

type Management = Pick<
  ThreadManagementService["Service"],
  "getThreadShell" | "listAppOwnedChildThreadIds"
>;

// A completed child may still have a live delegate of its own.
const familyIdle = Effect.fn("plan.familyIdle")(function* (parent: ThreadId, service: Management) {
  const family = new Set([parent]);
  for (const id of family) {
    if (busy(yield* service.getThreadShell(id))) return false;
    for (const child of yield* service.listAppOwnedChildThreadIds(id)) family.add(child);
  }
  // An idle parent can resume while a large family is being checked.
  return !busy(yield* service.getThreadShell(parent));
});

// Releasing an idle parent's reservation must never cancel or forget a running child.
export const idleOwners = Effect.fn("plan.idleOwners")(function* (
  root: string,
  thread: string,
  service: Management,
) {
  const owners = yield* Effect.try({
    try: () => claimOwners(root, thread),
    catch: () => ({ _tag: "PlanReadError" as const }),
  });
  const idle = new Map<string, number>();
  for (const owner of owners) {
    const id = ThreadId.make(owner.thread);
    if (yield* familyIdle(id, service)) idle.set(owner.thread, owner.revision);
  }
  return idle;
});
