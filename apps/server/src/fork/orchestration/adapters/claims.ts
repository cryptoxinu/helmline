import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as Effect from "effect/Effect";
import type { ThreadManagementService } from "../../../orchestration-v2/ThreadManagementService.ts";
import { claimOwners } from "./journal.ts";

function busy(shell: OrchestrationV2ThreadShell | null) {
  return (
    shell !== null &&
    (shell.activeRunId !== null ||
      (shell.runningSubagentCount ?? 0) > 0 ||
      (shell.pendingBackgroundTasks?.length ?? 0) > 0)
  );
}

// Releasing an idle parent's reservation must never cancel or forget a running child.
export const idleOwners = Effect.fn("plan.idleOwners")(function* (
  root: string,
  thread: string,
  service: ThreadManagementService["Service"],
) {
  const owners = yield* Effect.try({
    try: () => claimOwners(root, thread),
    catch: () => ({ _tag: "PlanReadError" as const }),
  });
  const idle = new Map<string, number>();
  for (const owner of owners) {
    const id = ThreadId.make(owner.thread);
    if (busy(yield* service.getThreadShell(id))) continue;
    const children = yield* service.listAppOwnedChildThreadIds(id);
    let found = false;
    for (const child of children) {
      if (busy(yield* service.getThreadShell(child))) {
        found = true;
        break;
      }
    }
    if (!found) idle.set(owner.thread, owner.revision);
  }
  return idle;
});
