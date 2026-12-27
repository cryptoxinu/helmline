import { anchored } from "./identity-edits.mjs";

const root = "apps/server/src/orchestration-v2/";
const continuation = root + "RestartContinuation.ts";
const tests = root + "ThreadManagementService.test.ts";
const note = "    const noteText =";
const fixture = "// The first run awaits a command that a later message's run leaves open.";

export const edits = [
  anchored(
    "restart-delegate-import",
    continuation,
    "  isOrchestrationV2WorkActive,",
    "  isDelegatedAppThread,\n  isOrchestrationV2WorkActive,",
  ),
  anchored(
    "restart-respect-held-delegate-queue",
    continuation,
    note,
    `    // Recovery has committed its queue holds before this effect runs. A settled
    // delegate's lost-work notice can wait for the next message. Keep parent cleanup.
    if (note.settled && isDelegatedAppThread(projection.thread) &&
      projection.runs.some((run) => run.status === "queued" && run.queueHeld === true))
      return yield* skip("held-delegate-queue");
${note}`,
  ),
  anchored(
    "restart-test-import",
    tests,
    'import { runOutcome } from "./RestartBackgroundNote.ts";',
    `import { runOutcome } from "./RestartBackgroundNote.ts";
import { continueRestartedRun } from "./RestartContinuation.ts";`,
  ),
  anchored(
    "restart-held-delegate-queue-test",
    tests,
    fixture,
    `it.effect.each([
  { child: true, queued: true, settled: true, dispatches: 0 },
  { child: true, queued: false, settled: true, dispatches: 1 },
  { child: false, queued: true, settled: true, dispatches: 1 },
  { child: true, queued: true, settled: false, dispatches: 1 },
])("restart notice respects held work (child=$child queued=$queued settled=$settled)", (scenario) =>
  Effect.gen(function* () {
    const threads = yield* ThreadManagementService.ThreadManagementService;
    const sink = yield* EventSink.EventSinkV2;
    const recovery = yield* ProviderRuntimeRecovery.ProviderRuntimeRecoveryService;
    const now = yield* DateTime.now;
    const parent = makeThread(ThreadId.make("thread:parent"), now);
    const child = makeThread(ThreadId.make("thread:delegate"), now, {
      creationSource: "mcp",
      lineage: { parentThreadId: parent.id, relationshipToParent: "subagent", rootThreadId: parent.id },
    });
    const thread = scenario.child ? child : parent;
    const source = makeRun(thread.id, RunId.make("source"), now, scenario.settled ? {
      restartCancelledBackgroundWork: [{ kind: "shell", label: "build", awaited: true }],
    } : { status: "cancelled", completedAt: now });
    const queued = makeRun(thread.id, RunId.make("follow-up"), now, {
      ordinal: 2, status: "queued", queuePosition: 1,
    });
    yield* sink.write({
      events: [
        threadCreatedEvent("parent", parent),
        threadCreatedEvent("child", child),
        runEvent("source", "run.created", source),
        ...(scenario.queued ? [
          runEvent("queued", "run.created", queued),
          messageUpdatedEvent("follow-up", makeMessage(thread.id, queued.userMessageId, now, {
            role: "user", runId: queued.id,
          })),
        ] : []),
      ],
    });
    yield* recovery.reconcile("startup");
    const dispatch = vi.fn(() => Effect.succeed({ sequence: 1, storedEvents: [] }));
    const recoverDelegatedTask = vi.fn(() => Effect.void);
    yield* continueRestartedRun({ threadId: thread.id, sourceRunId: source.id }).pipe(
      Effect.provideService(ThreadManagementService.ThreadManagementService, {
        ...threads, dispatch, recoverDelegatedTask,
      }),
    );
    expect(dispatch).toHaveBeenCalledTimes(scenario.dispatches);
    expect(recoverDelegatedTask).toHaveBeenCalledWith(thread.id, {sourceRunId: source.id});
    if (scenario.queued) {
      const {runs} = yield* threads.getThreadRecords(thread.id, ["runs"]);
      expect(runs.find((run) => run.id === queued.id)).toMatchObject({
        status: "queued", queueHeld: true,
      });
    }
  }).pipe(Effect.provide(makeLayer({settings: {continueThreadsAfterServerUpdate: true}}))),
);

${fixture}`,
  ),
];
