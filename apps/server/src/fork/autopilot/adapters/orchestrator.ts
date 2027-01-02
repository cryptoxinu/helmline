// Autopilot on upstream's orchestrator, provider list, settings and scheduler.
import { CommandId, MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ProjectionStore from "../../../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import type { Account } from "@t3tools/fork-core/accountChoice";
import { AutopilotError, type AutopilotPort, type StoppedThread } from "../port.ts";
import { selectionOn, toAccounts } from "@t3tools/fork-core/adapters/accountChoice";
import { EmptiedAccounts, layerEmptied } from "./emptied.ts";
import { layerLine, ThreadsInLine } from "./line.ts";

type Candidate = Effect.Success<
  ReturnType<ProjectionStore.ProjectionStoreV2["Service"]["getLimitRecoveryCandidates"]>
>[number];

/** The thread in our words, or nothing when a person set it aside or it waits for an answer. */
function toStopped(row: Candidate, now: DateTime.Utc): ReadonlyArray<StoppedThread> {
  const isSnoozed = row.snoozedUntil != null && DateTime.isGreaterThan(row.snoozedUntil, now);
  if (row.archivedAt !== null || row.settledOverride === "settled" || isSnoozed) return [];
  // Stopped by a person, or told to stay stopped.
  if (row.limitRecovery?.runId === row.latestRunId && !row.limitRecovery.autoResume) return [];
  if (row.pendingRuntimeRequest !== null || !row.latestRunId || !row.providerInstanceId) return [];
  return [
    {
      threadId: row.id,
      runId: row.latestRunId,
      accountId: row.providerInstanceId,
      model: row.latestRunModel,
      resetsAt: row.usageLimitResetAt ? Date.parse(row.usageLimitResetAt) : null,
    },
  ];
}

/** What changing the account in the message box and pressing Resume sends. */
function toCommand(
  thread: StoppedThread,
  modelSelection: ModelSelection,
  names: { readonly from: string; readonly to: string },
  now: DateTime.Utc,
) {
  // A refused command stays refused under its id, so each attempt has its own.
  const key = `autopilot:${thread.runId}:${DateTime.toEpochMillis(now)}`;
  return {
    type: "message.dispatch",
    commandId: CommandId.make(key),
    messageId: MessageId.make(key),
    threadId: ThreadId.make(thread.threadId),
    manualContinuationOfRunId: RunId.make(thread.runId),
    modelSelection,
    notification: {
      source: { kind: "system" },
      outcome: "updated",
      summary: `${names.from} reached its limit. Continuing with ${names.to}.`,
    },
    text: "",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "agent",
    creationSource: "server",
  } as const;
}

const inOurWords = Effect.mapError((cause: unknown) => new AutopilotError({ cause }));

const makePort = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const settings = yield* ServerSettings.ServerSettingsService;

  const stoppedThreads = Effect.gen(function* () {
    const now = yield* DateTime.now;
    const rows = yield* projections.getLimitRecoveryCandidates({
      now,
      activeLimitsOnly: true,
      autoResume: true,
      snooze: false,
    });
    return rows.flatMap((row) => toStopped(row, now));
  }).pipe(inOurWords);

  const read = Effect.fnUntraced(function* (thread: StoppedThread) {
    const shell = yield* projections.getThreadShell(ThreadId.make(thread.threadId));
    if (shell === null) return yield* Effect.die(new Error(`no thread ${thread.threadId}`));
    const { relationshipToParent, parentThreadId } = shell.lineage;
    const parent =
      relationshipToParent === "subagent" && parentThreadId !== null
        ? yield* projections.getThreadShell(parentThreadId)
        : shell;
    return {
      shell,
      // Nobody waits for a subagent once the thread that started it is put aside.
      isWanted: parent !== null && !parent.archivedAt && parent.settledOverride !== "settled",
      providers: yield* registry.getProviders,
      settings: yield* settings.getSettings,
    };
  });

  const carryOn = Effect.fnUntraced(function* (thread: StoppedThread, to: Account, from: Account) {
    const { shell, isWanted, providers, settings } = yield* read(thread);
    const provider = providers.find(({ instanceId }) => instanceId === to.id);
    const selection =
      provider && selectionOn(provider, shell.modelSelection, settings.fallbackModelSelection);
    // Chosen a moment ago: since then a person or a provider may have changed what it rests on.
    if (!isWanted || selection?.model !== to.model)
      return yield* Effect.fail("the thread or the account changed after it was chosen");
    const names = { from: from.label, to: to.label };
    yield* threads.dispatch(toCommand(thread, selection, names, yield* DateTime.now));
  });

  return {
    emptied: yield* EmptiedAccounts,
    inLine: yield* ThreadsInLine,
    preferences: settings.getSettings.pipe(
      Effect.map(({ switchAccountsAtLimit, switchProvidersAtLimit }) => ({
        sameVendor: switchAccountsAtLimit,
        otherVendors: switchProvidersAtLimit,
      })),
      Effect.orDie,
    ),
    stoppedThreads,
    accountsFor: (thread) =>
      read(thread).pipe(
        Effect.map(({ shell, isWanted, providers, settings }) =>
          isWanted
            ? toAccounts({
                providers: providers.filter(
                  ({ showInteractionModeToggle }) =>
                    shell.interactionMode !== "plan" || showInteractionModeToggle !== false,
                ),
                settings,
                projectId: shell.projectId,
                thread: shell.modelSelection,
              })
            : [],
        ),
        inOurWords,
      ),
    carryOn: (thread, to, from) => carryOn(thread, to, from).pipe(inOurWords),
  } satisfies AutopilotPort;
});

/** @param start makes the look that the scheduler repeats */
export const layer = <E>(start: (port: AutopilotPort) => () => Effect.Effect<void, E>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const scheduler = yield* Scheduler.Scheduler;
      const look = start(yield* makePort);
      yield* scheduler.register("autopilot", look());
    }),
  ).pipe(Layer.provide([layerEmptied, layerLine]));
