import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as McpToolkitSupport from "../../../../testkit/McpToolkitSupport.ts";
import { ClaudeProviderCapabilities } from "../../../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as ProviderAdapterRegistry from "../../../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadImport from "../../../orchestration-v2/ThreadImportService.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import { withAutoEntries } from "./autoEntry.ts";
import { importsWithAuto, threadsWithAuto } from "./autoRouting.ts";

const id = (name: string) => ProviderInstanceId.make(name);
const THREAD = ThreadId.make("thread:auto");

/** The clock of these tests stands at 1970, so every one of these limits is still ahead. */
const account = (name: string, usedPercent: number, resetsAt: string): ServerProvider => ({
  instanceId: id(name),
  driver: ProviderDriverKind.make("claudeAgent"),
  displayName: name,
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-01-01T00:00:00.000Z",
  models: ["claude-one", ...(name === "third" ? ["claude-new"] : [])].map((slug) => ({
    slug,
    name: slug,
    isCustom: false,
    capabilities: null,
  })),
  slashCommands: [],
  skills: [],
  usageLimits: {
    checkedAt: "2026-01-01T00:00:00.000Z",
    windows: [{ id: "seven_day", kind: "weekly", label: "Weekly", usedPercent, resetsAt }],
  },
});

const accounts = [
  account("claudeAgent", 1, "2026-01-08T00:00:00.000Z"),
  account("second", 83, "2026-01-03T00:00:00.000Z"),
  account("third", 27, "2026-01-05T00:00:00.000Z"),
  account("empty", 100, "2026-01-02T00:00:00.000Z"),
];
const AUTO = withAutoEntries(accounts).at(-1)!.instanceId;

const codex: ServerProvider = {
  ...account("codex", 1, "2026-01-02T00:00:00.000Z"),
  driver: ProviderDriverKind.make("codex"),
};

/** Refuses every thread with the name of the account that it came with. */
const layerArrivals = Layer.succeed(
  ThreadImport.ThreadImportService,
  ThreadImport.ThreadImportService.of({
    importThread: ({ source, modelSelection }) =>
      new ThreadImport.ThreadImportWriteError({
        threadId: source.threadId,
        cause: modelSelection.instanceId,
      }),
  }),
);

/** Upstream's real threads, on accounts that never answer. */
const makeApp = Effect.gen(function* () {
  const cwd = yield* checkpointWorkspace("auto");
  const providers = [...accounts, codex];
  const base = McpToolkitSupport.makeMcpTestBaseLayer({
    prefix: "auto-",
    name: "auto",
    adapterRegistry: ProviderAdapterRegistry.layerFromAdapters(
      providers.map(({ instanceId, driver }) =>
        McpToolkitSupport.makeScriptedProviderAdapter({
          instanceId,
          driver,
          model: "claude-one",
          cwd,
          capabilities: ClaudeProviderCapabilities,
          turns: [],
        }),
      ),
    ),
    settings: {
      providerInstances: Object.fromEntries(
        providers.map(({ instanceId, driver }) => [instanceId, { driver, enabled: true }]),
      ),
    },
  });
  const layerAccounts = Layer.effect(
    ProviderRegistry.ProviderRegistry,
    Effect.map(ProviderRegistry.ProviderRegistry, (plain) =>
      ProviderRegistry.ProviderRegistry.of({
        ...plain,
        getProviders: Effect.succeed(providers),
      }),
    ),
  ).pipe(Layer.provide(ProviderRegistry.layerEmpty));
  // The base brings an empty list of accounts, so ours comes after it.
  const layer = Layer.mergeAll(
    threadsWithAuto(Layer.merge(base, layerAccounts)),
    importsWithAuto(Layer.merge(layerArrivals, layerAccounts)).pipe(Layer.provide(base)),
  ).pipe(Layer.provideMerge(base));
  return { cwd, layer };
});

const startThread = Effect.fnUntraced(function* (cwd: string, instanceId: ProviderInstanceId) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* threads.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create"),
    threadId: THREAD,
    projectId: ProjectId.make("project:auto"),
    title: "Thread",
    modelSelection: { instanceId, model: "claude-one" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: cwd,
    createdBy: "user",
    creationSource: "web",
  });
});

const say = Effect.fnUntraced(function* (key: string, model?: string) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* threads.dispatch({
    type: "message.dispatch",
    commandId: CommandId.make(key),
    threadId: THREAD,
    messageId: MessageId.make(`message:${key}`),
    ...(model === undefined ? {} : { modelSelection: { instanceId: AUTO, model } }),
    text: "Fix the build",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "user",
    creationSource: "web",
  });
});

const accountNow = ThreadManagement.ThreadManagementService.use((threads) =>
  threads.getThreadRecords(THREAD, []),
).pipe(Effect.map(({ thread }) => thread.modelSelection.instanceId));

it.effect("a new thread starts on the account that refills soonest", () =>
  Effect.gen(function* () {
    const { cwd, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd, AUTO);
      assert.equal(yield* accountNow, "second");
    }).pipe(Effect.provide(layer));
  }),
);

it.effect.each([
  { what: "stays while its account has room", on: "third", model: "claude-one", goesTo: "third" },
  { what: "comes over from another vendor", on: "codex", model: "claude-one", goesTo: "second" },
  { what: "goes where the model is", on: "claudeAgent", model: "claude-new", goesTo: "third" },
  { what: "leaves an account that is used up", on: "empty", model: "claude-one", goesTo: "second" },
])("a message to a thread with Auto: it $what", ({ on, model, goesTo }) =>
  Effect.gen(function* () {
    const { cwd, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd, id(on));
      yield* say("first", model);
      assert.equal(yield* accountNow, goesTo);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a message to an agent that is working stays on its account", () =>
  Effect.gen(function* () {
    const { cwd, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd, id("empty"));
      yield* say("first");
      yield* say("second", "claude-one");
      assert.equal(yield* accountNow, "empty");
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a model that no account offers is refused and names what to do", () =>
  Effect.gen(function* () {
    const { cwd, layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      yield* startThread(cwd, id("third"));
      const error = yield* Effect.flip(say("first", "claude-gone"));
      assert.match(error.message, /No account offers this model/);
      assert.equal(yield* accountNow, "third");
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a thread that arrives from another computer gets an account of this one", () =>
  Effect.gen(function* () {
    const { layer } = yield* makeApp;
    yield* Effect.gen(function* () {
      const arrivals = yield* ThreadImport.ThreadImportService;
      const refused = yield* Effect.flip(
        arrivals.importThread({
          projectId: ProjectId.make("project:auto"),
          source: {
            environmentId: EnvironmentId.make("other"),
            threadId: THREAD,
            handoffId: "handoff",
          },
          title: "Thread",
          modelSelection: { instanceId: AUTO, model: "claude-one" },
          runtimeMode: "full-access",
          interactionMode: "default",
          linkOrigin: undefined,
          messages: [],
        }),
      );
      assert.propertyVal(refused, "cause", "second");
    }).pipe(Effect.provide(layer));
  }),
);
