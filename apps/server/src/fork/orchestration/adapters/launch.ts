import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Effect from "effect/Effect";
import type { ThreadManagementService } from "../../../orchestration-v2/ThreadManagementService.ts";
import { idleOwners } from "./claims.ts";
import { currentLaunches } from "./journal.ts";

const denied = () =>
  new OrchestratorMcpFailure({
    code: "invalid_request",
    message:
      "No active plan claim matches this launch. Read orchestration_plan and check the pause, owner, target and clientRequestId.",
  });

// Called after target resolution and worktree checks, immediately before a new dispatch.
export const checkLaunch = Effect.fn("plan.checkLaunch")(function* (
  root: string,
  thread: string,
  project: string,
  key: string,
  model: { readonly instanceId: string; readonly model: string },
  service: Pick<
    ThreadManagementService["Service"],
    "getThreadShell" | "listAppOwnedChildThreadIds"
  >,
) {
  const idle = yield* idleOwners(root, thread, service).pipe(Effect.mapError(denied));
  const candidates = yield* Effect.try({
    try: () => currentLaunches(root, thread, project, idle),
    catch: denied,
  });
  if (
    !candidates.some(
      (c) =>
        c.clientRequestId === key &&
        c.target.providerInstanceId === model.instanceId &&
        c.target.model === model.model,
    )
  )
    return yield* denied();
});
