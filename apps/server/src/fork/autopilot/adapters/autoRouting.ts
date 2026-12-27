// Puts a real account where a phone or the Mac chose "Auto", before upstream sees the command.
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as ThreadImport from "../../../orchestration-v2/ThreadImportService.ts";
import * as ThreadLaunch from "../../../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import { standIn } from "@t3tools/fork-core/accountChoice";
import { offers, toAccounts } from "@t3tools/fork-core/adapters/accountChoice";
import { vendorOfAuto } from "./autoEntry.ts";
import { EmptiedAccounts, layerEmptied } from "./emptied.ts";

type Threads = ThreadManagement.ThreadManagementService["Service"];
type Command = Parameters<Threads["dispatch"]>[0];

interface Place {
  readonly projectId: ProjectId;
  /** The account the thread is on; null for a new one. */
  readonly current: string | null;
  readonly isWorking: boolean;
}

const newThreadIn = (projectId: ProjectId): Place => ({
  projectId,
  current: null,
  isWorking: false,
});

/** Told apart by nobody but its reader: upstream handles it like an account that is turned off. */
class NoAccountError extends ThreadManagement.ThreadManagementProviderInstanceDisabledError {
  override get message(): string {
    return "No account offers this model. Choose another model, or sign in to an account that has it.";
  }
}

const makeChoose = Effect.fnUntraced(function* (
  registry: ProviderRegistry.ProviderRegistry["Service"],
) {
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const emptied = yield* EmptiedAccounts;
  return Effect.fnUntraced(function* (selection: ModelSelection, place: Place) {
    const vendor = vendorOfAuto(selection.instanceId);
    if (vendor === null) return selection;
    const providers = yield* registry.getProviders;
    const settings = yield* serverSettings.getSettings.pipe(Effect.orDie);
    // An account that really has this name is itself.
    if (providers.some(({ instanceId }) => instanceId === selection.instanceId)) return selection;
    const offering = toAccounts({
      providers: providers.filter(
        (provider) => provider.driver === vendor && offers(provider, selection.model),
      ),
      settings,
      projectId: place.projectId,
      thread: selection,
    });
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    // With none ready, the first one says for itself what is wrong with it.
    const chosen = standIn({ ...place, accounts: offering, emptied, now }) ?? offering[0];
    const provider = providers.find(({ instanceId }) => instanceId === chosen?.id);
    if (provider) return { ...selection, instanceId: provider.instanceId };
    const { projectId } = place;
    return yield* new NoAccountError({ projectId, instanceId: selection.instanceId });
  });
});

/** The choice a command carries, unless it is about an account on another machine. */
const choiceIn = (command: Command): ModelSelection | undefined =>
  "modelSelection" in command && command.type !== "delegated_task.remote.request"
    ? command.modelSelection
    : undefined;

const isAuto = (selection: ModelSelection | undefined): selection is ModelSelection =>
  selection !== undefined && vendorOfAuto(selection.instanceId) !== null;

const makeThreads = Effect.gen(function* () {
  const threads = yield* ThreadManagement.ThreadManagementService;
  // Upstream runs its threads without a list of accounts in many of its tests.
  const registry = yield* Effect.serviceOption(ProviderRegistry.ProviderRegistry);
  if (Option.isNone(registry)) return threads;
  const choose = yield* makeChoose(registry.value);
  const placeOf = Effect.fnUntraced(function* (command: Command) {
    if ("projectId" in command && command.projectId) return newThreadIn(command.projectId);
    const isChild = "parentThreadId" in command;
    const threadId = isChild ? command.parentThreadId : "threadId" in command && command.threadId;
    if (!threadId) return null;
    const active = { runStatuses: ThreadManagement.ACTIVE_RUN_STATUSES };
    const { thread, runs } = yield* threads.getThreadRecords(threadId, ["runs"], active);
    if (isChild) return newThreadIn(thread.projectId);
    const current = thread.modelSelection.instanceId;
    return { projectId: thread.projectId, current, isWorking: runs.length > 0 };
  });
  return ThreadManagement.ThreadManagementService.of({
    ...threads,
    dispatch: Effect.fnUntraced(function* (command) {
      const choice = choiceIn(command);
      if (!isAuto(choice)) return yield* threads.dispatch(command);
      const place: Place | null = yield* placeOf(command);
      const modelSelection = place ? yield* choose(choice, place) : choice;
      return yield* threads.dispatch({ ...command, modelSelection } as Command);
    }),
  });
});

const makeLaunch = Effect.gen(function* () {
  const launches = yield* ThreadLaunch.ThreadLaunchService;
  const choose = yield* makeChoose(yield* ProviderRegistry.ProviderRegistry);
  return ThreadLaunch.ThreadLaunchService.of({
    ...launches,
    launch: Effect.fnUntraced(function* (input) {
      const modelSelection = yield* choose(input.modelSelection, newThreadIn(input.projectId));
      return yield* launches.launch({ ...input, modelSelection });
    }),
  });
});

const makeImports = Effect.gen(function* () {
  const imports = yield* ThreadImport.ThreadImportService;
  const registry = yield* Effect.serviceOption(ProviderRegistry.ProviderRegistry);
  if (Option.isNone(registry)) return imports;
  const choose = yield* makeChoose(registry.value);
  return ThreadImport.ThreadImportService.of({
    importThread: Effect.fnUntraced(function* (input) {
      const modelSelection = yield* choose(input.modelSelection, newThreadIn(input.projectId)).pipe(
        Effect.mapError((cause) => {
          const { threadId } = input.source;
          return new ThreadImport.ThreadImportWriteError({ threadId, cause });
        }),
      );
      return yield* imports.importThread({ ...input, modelSelection });
    }),
  });
});

/** Upstream's thread commands, for which "Auto" is an account like any other. */
export const threadsWithAuto = <E, R>(
  layer: Layer.Layer<ThreadManagement.ThreadManagementService, E, R>,
) =>
  Layer.effect(ThreadManagement.ThreadManagementService, makeThreads).pipe(
    Layer.provide([layer, layerEmptied]),
  );

/** The same for a message that starts a new thread. */
export const launchesWithAuto = <E, R>(
  layer: Layer.Layer<ThreadLaunch.ThreadLaunchService, E, R>,
) =>
  Layer.effect(ThreadLaunch.ThreadLaunchService, makeLaunch).pipe(
    Layer.provide([layer, layerEmptied]),
  );

/** The same for a thread that arrives from another computer, where the entry stood for others. */
export const importsWithAuto = <E, R>(layer: Layer.Layer<ThreadImport.ThreadImportService, E, R>) =>
  Layer.effect(ThreadImport.ThreadImportService, makeImports).pipe(
    Layer.provide([layer, layerEmptied]),
  );
