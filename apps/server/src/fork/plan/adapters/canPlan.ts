// Plan means that nothing changes yet. An agent without a planning mode would take the message and begin, so a
// person's message to it is refused while Plan is on.
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as ThreadLaunch from "../../../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";

/** Told apart by nobody but its reader: upstream handles it like an account that is turned off. */
class CannotPlanError extends ThreadManagement.ThreadManagementProviderInstanceDisabledError {
  override get message(): string {
    return "This agent cannot plan. Turn Plan off, or plan with another model.";
  }
}

const makeRefuse =
  ({ getProviders }: ProviderRegistry.ProviderRegistry["Service"]) =>
  (projectId: ProjectId, { instanceId }: ModelSelection) =>
    Effect.flatMap(getProviders, (providers) => {
      const provider = providers.find((candidate) => candidate.instanceId === instanceId);
      return provider?.showInteractionModeToggle === false
        ? Effect.fail(new CannotPlanError({ projectId, instanceId }))
        : Effect.void;
    });

type Command = Parameters<ThreadManagement.ThreadManagementService["Service"]["dispatch"]>[0];

/** What a person sends, moves to another model or answers with one, and what goes on after a stop. */
function mayChooseAgent(
  command: Command,
): command is Extract<
  Command,
  { type: "message.dispatch" | "queued-run.edit" | "runtime-request.respond" }
> {
  // Reports of helpers and other agents arrive in any mode; they belong to work that is under way. A build ends Plan.
  if (command.type === "message.dispatch")
    return (
      command.sourcePlanRef === undefined &&
      (command.createdBy === "user" || command.manualContinuationOfRunId !== undefined)
    );
  return (
    (command.type === "queued-run.edit" || command.type === "runtime-request.respond") &&
    command.modelSelection !== undefined
  );
}

const makeThreads = Effect.gen(function* () {
  const threads = yield* ThreadManagement.ThreadManagementService;
  // Upstream runs its threads without a list of accounts in many of its tests.
  const registry = yield* Effect.serviceOption(ProviderRegistry.ProviderRegistry);
  if (Option.isNone(registry)) return threads;
  const refuse = makeRefuse(registry.value);
  return ThreadManagement.ThreadManagementService.of({
    ...threads,
    dispatch: Effect.fnUntraced(function* (command) {
      if (mayChooseAgent(command)) {
        const { thread } = yield* threads.getThreadRecords(command.threadId, []);
        if (thread.interactionMode === "plan")
          yield* refuse(thread.projectId, command.modelSelection ?? thread.modelSelection);
      }
      return yield* threads.dispatch(command);
    }),
  });
});

const makeLaunches = Effect.gen(function* () {
  const launches = yield* ThreadLaunch.ThreadLaunchService;
  const refuse = makeRefuse(yield* ProviderRegistry.ProviderRegistry);
  return ThreadLaunch.ThreadLaunchService.of({
    ...launches,
    launch: Effect.fnUntraced(function* (input) {
      if (input.interactionMode === "plan") yield* refuse(input.projectId, input.modelSelection);
      return yield* launches.launch(input);
    }),
  });
});

/** Upstream's thread commands, which plan or refuse, but never build unasked. */
export const threadsThatPlan = <E, R>(
  layer: Layer.Layer<ThreadManagement.ThreadManagementService, E, R>,
) => Layer.effect(ThreadManagement.ThreadManagementService, makeThreads).pipe(Layer.provide(layer));

/** The same for a message that starts a new thread. */
export const launchesThatPlan = <E, R>(
  layer: Layer.Layer<ThreadLaunch.ThreadLaunchService, E, R>,
) => Layer.effect(ThreadLaunch.ThreadLaunchService, makeLaunches).pipe(Layer.provide(layer));
