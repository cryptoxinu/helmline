import { assert, it } from "@effect/vitest";
import { CommandId, MessageId, PlanId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import { threadsThatPlan } from "./canPlan.ts";

const THREAD = ThreadId.make("thread:can-plan");
const driver = ProviderDriverKind.make("claudeAgent");
const account = (name: string, showInteractionModeToggle?: boolean): ServerProvider => ({
  instanceId: ProviderInstanceId.make(name),
  driver,
  displayName: name,
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-01-01T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
  ...(showInteractionModeToggle === undefined ? {} : { showInteractionModeToggle }),
});
const providers = [account("planner"), account("doer", false)];

/** Upstream's real threads, on accounts that never answer. */
const makeApp = Effect.gen(function* () {
  const cwd = yield* checkpointWorkspace("can-plan");
  const base = McpToolkitSupport.makeMcpTestBaseLayer({
    prefix: "can-plan-",
    name: "can-plan",
    adapterRegistry: ProviderAdapterRegistry.layerFromAdapters(
      providers.map(({ instanceId }) =>
        McpToolkitSupport.makeScriptedProviderAdapter({
          instanceId,
          driver,
          model: "one",
          cwd,
          capabilities: ClaudeProviderCapabilities,
          turns: [],
        }),
      ),
    ),
    settings: {
      providerInstances: Object.fromEntries(
        providers.map(({ instanceId }) => [instanceId, { driver, enabled: true }]),
      ),
    },
  });
  const layerAccounts = Layer.effect(
    ProviderRegistry.ProviderRegistry,
    Effect.map(ProviderRegistry.ProviderRegistry, (plain) =>
      ProviderRegistry.ProviderRegistry.of({ ...plain, getProviders: Effect.succeed(providers) }),
    ),
  ).pipe(Layer.provide(ProviderRegistry.layerEmpty));
  const layer = threadsThatPlan(Layer.merge(base, layerAccounts)).pipe(Layer.provideMerge(base));
  return { cwd, layer };
});

const startThread = Effect.fnUntraced(function* (cwd: string, interactionMode: "plan" | "default") {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* threads.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create"),
    threadId: THREAD,
    projectId: ProjectId.make("project:can-plan"),
    title: "Thread",
    modelSelection: { instanceId: ProviderInstanceId.make("planner"), model: "one" },
    runtimeMode: "full-access",
    interactionMode,
    branch: null,
    worktreePath: cwd,
    createdBy: "user",
    creationSource: "web",
  });
});

const say = Effect.fnUntraced(function* (to: string, createdBy: "user" | "agent" = "user") {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* threads.dispatch({
    type: "message.dispatch",
    commandId: CommandId.make(`${to} ${createdBy}`),
    threadId: THREAD,
    messageId: MessageId.make(`message:${to}:${createdBy}`),
    modelSelection: { instanceId: ProviderInstanceId.make(to), model: "one" },
    text: "Add a door",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy,
    creationSource: "web",
  });
  const { runs } = yield* threads.getThreadRecords(THREAD, ["runs"]);
  return runs.length;
});

it.effect("an agent that cannot plan gets no message while Plan is on", () =>
  Effect.gen(function* () {
    const { cwd, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd, "plan");
      const error = yield* Effect.flip(say("doer"));
      assert.match(error.message, /^This agent cannot plan/);
      assert.equal(yield* say("planner"), 1);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("such an agent may build, which ends Plan", () =>
  Effect.gen(function* () {
    const { cwd, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      const threads = yield* ThreadManagement.ThreadManagementService;
      yield* startThread(cwd, "plan");
      const error = yield* Effect.flip(
        threads.dispatch({
          type: "message.dispatch",
          commandId: CommandId.make("build"),
          threadId: THREAD,
          messageId: MessageId.make("message:build"),
          modelSelection: { instanceId: ProviderInstanceId.make("doer"), model: "one" },
          sourcePlanRef: { threadId: THREAD, planId: PlanId.make("plan:none") },
          text: "Build",
          attachments: [],
          dispatchMode: { type: "start_immediately" },
          createdBy: "user",
          creationSource: "web",
        }),
      );
      // It gets as far as the plan itself, and there is none here.
      assert.notMatch(error.message, /cannot plan/);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a waiting message cannot be moved to such an agent either", () =>
  Effect.gen(function* () {
    const { cwd, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      const threads = yield* ThreadManagement.ThreadManagementService;
      yield* startThread(cwd, "plan");
      yield* say("planner");
      const { runs } = yield* threads.getThreadRecords(THREAD, ["runs"]);
      const error = yield* Effect.flip(
        threads.dispatch({
          type: "queued-run.edit",
          commandId: CommandId.make("edit"),
          threadId: THREAD,
          runId: runs[0]!.id,
          text: "Add a window",
          modelSelection: { instanceId: ProviderInstanceId.make("doer"), model: "one" },
        }),
      );
      assert.match(error.message, /^This agent cannot plan/);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("it gets the report of a helper, and any message once Plan is off", () =>
  Effect.gen(function* () {
    const reporting = yield* makeApp;
    yield* startThread(reporting.cwd, "plan").pipe(
      Effect.andThen(say("doer", "agent")),
      Effect.map((runs) => assert.equal(runs, 1)),
      Effect.provide(reporting.layer),
    );
    const building = yield* makeApp;
    yield* startThread(building.cwd, "default").pipe(
      Effect.andThen(say("doer")),
      Effect.map((runs) => assert.equal(runs, 1)),
      Effect.provide(building.layer),
    );
  }),
);
