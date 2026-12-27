// The hooks of plan mode in the server; see `apps/server/src/fork/plan`.
import { anchored } from "./identity-edits.mjs";

export const serverEdits = [
  // Only Claude puts its older plans away. Left open, one of them would wait for the person once Plan is on again.
  // So a build closes them, and only the newest can be built: a phone may still show the one before, or one that is
  // being changed.
  anchored(
    "plan-build-closes-older",
    "apps/server/src/orchestration-v2/Orchestrator.ts",
    /^ {4}if \(sourcePlan !== null && sourcePlan\.status !== "active"\) \{[\s\S]*?^ {4}const completeSourcePlan = [\s\S]*?^ {10}\}\);\n/m,
    `    const openPlans =
      sourcePlan === null
        ? []
        : yield* projectionStore
            .getThreadRecords(sourcePlan.threadId, ["plans", "turnItems"], {
              turnItemTypes: ["proposed_plan"],
            })
            .pipe(
              mapDispatchError(command),
              Effect.map(({ plans, turnItems }) => {
                const written = new Map(
                  turnItems.flatMap((item) =>
                    item.type === "proposed_plan" ? [[item.planId, item.ordinal]] : [],
                  ),
                );
                return plans
                  .flatMap((plan) =>
                    plan.kind === "proposed_plan" && plan.status === "active" ? [plan] : [],
                  )
                  .toSorted((a, b) => (written.get(b.id) ?? -1) - (written.get(a.id) ?? -1));
              }),
            );
    if (sourcePlanProjection?.runs.some((run) => isActiveRun(run) || run.status === "queued")) {
      return yield* new OrchestratorDispatchError({
        commandId: command.commandId,
        commandType: command.type,
        cause:
          "This plan may still change: a message to its thread is at work or waits. Build when it is done.",
      });
    }
    if (sourcePlan !== null && openPlans[0]?.id !== sourcePlan.id) {
      return yield* new OrchestratorDispatchError({
        commandId: command.commandId,
        commandType: command.type,
        cause: "This plan is out of date: it was built already, or a newer one took its place.",
      });
    }
    if (command.sourcePlanRef !== undefined) {
      // The access and the end of Plan are saved with the build, or not at all.
      const { runtimeMode = projection.thread.runtimeMode } = command.sourcePlanRef;
      const planned = (yield* Ref.get(events)).length;
      if (runtimeMode !== projection.thread.runtimeMode) {
        const { commandId, threadId } = command;
        // Named, because a thread's change can itself send a message.
        const saved: Effect.Effect<unknown, OrchestratorV2Error> = dispatchThreadMutation(
          { type: "thread.runtime-mode.set", commandId, threadId, runtimeMode },
          events,
          effects,
        );
        yield* saved;
      }
      yield* emit(
        events,
        command,
      )({
        type: "thread.interaction-mode-updated",
        threadId: command.threadId,
        providerInstanceId: projection.thread.providerInstanceId,
        occurredAt: yield* DateTime.now,
        // The change of access knows only what was stored before this command.
        payload: { ...projection.thread, runtimeMode, interactionMode: "default" },
      });
      for (const event of (yield* Ref.get(events)).slice(planned)) {
        projection = applyToProjection(projection, event);
      }
    }
    const completeSourcePlan = (occurredAt: DateTime.Utc) =>
      Effect.forEach(
        openPlans,
        (plan) =>
          emit(
            events,
            command,
          )({
            type: "plan.updated",
            threadId: plan.threadId,
            ...(plan.runId === null ? {} : { runId: plan.runId }),
            nodeId: plan.nodeId,
            occurredAt,
            payload: { ...plan, status: plan.id === sourcePlan?.id ? "completed" : "superseded" },
          }),
        { discard: true },
      );
`,
  ),
  // The settings of a build go with it, so that a lost connection leaves nothing changed behind.
  anchored(
    "plan-build-settings",
    "packages/contracts/src/orchestrationV2.ts",
    "    sourcePlanRef: Schema.optional(Schema.Struct({ threadId: ThreadId, planId: PlanId })),\n",
    `    /** Builds this plan: Plan goes off and the access is saved together with the message, or nothing is. */
    sourcePlanRef: Schema.optional(
      Schema.Struct({
        threadId: ThreadId,
        planId: PlanId,
        runtimeMode: Schema.optional(RuntimeMode),
      }),
    ),
`,
  ),
  anchored(
    "plan-build-capability",
    "packages/contracts/src/environment.ts",
    "  freshContext: Schema.optionalKey(Schema.Boolean),\n",
    `  freshContext: Schema.optionalKey(Schema.Boolean),
  /** Building a plan turns Plan off and saves the access in one step; older servers do neither. */
  planBuild: Schema.optionalKey(Schema.Boolean),
`,
  ),
  anchored(
    "plan-build-told",
    "apps/server/src/server.ts",
    "const layerServerEnvironment = ServerEnvironment.layer.pipe(\n",
    "const layerServerEnvironment = ForkServer.buildsInOneStep(ServerEnvironment.layer).pipe(\n",
  ),
  // Codex called a plan ready from its first words on, also one that was cut off by a stop or a restart.
  anchored(
    "plan-draft-until-whole",
    "apps/server/src/orchestration-v2/Adapters/CodexAdapter.ts",
    `                // A finished proposal stays active until Implement consumes it.
                status: "active",
`,
    `                // A finished proposal stays active until Implement consumes it.
                status: update.completed && !interrupted ? "active" : "draft",
`,
  ),
  anchored(
    "plan-draft-until-whole-test",
    "apps/server/src/orchestration-v2/Adapters/CodexAdapter.test.ts",
    `      assert.isNotNull(lastItem?.completedAt);
      assert.equal(lastNode?.status, "interrupted");
`,
    `      assert.isNotNull(lastItem?.completedAt);
      assert.equal(lastNode?.status, "interrupted");
      assert.equal(harness.eventsOf("plan.updated").at(-1)?.plan.status, "draft");
`,
  ),
  // Agents from the ACP registry say neither that they can plan nor when a plan is done.
  anchored(
    "plan-not-for-registry",
    "packages/provider-acp-registry/src/server/driver.ts",
    "    continuation: { groupKey: input.continuationKey },\n",
    "    continuation: { groupKey: input.continuationKey },\n    showInteractionModeToggle: false,\n",
  ),
];
