import { assert, it } from "@effect/vitest";
import { CommandId, MessageId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Orchestrator from "../../../orchestration-v2/Orchestrator.ts";
import { layerWorkers } from "../../compose.ts";
import {
  DRIVER,
  MODEL,
  FIRST,
  SECOND,
  OTHER,
  OTHER_DRIVER,
  OTHER_SECOND,
  THREAD,
  provider,
  makeApp,
  startThread,
  type Projection,
  waitFor,
  isRunning,
  hitLimit,
  finish,
  answerStop,
  drain,
  accountsUsed,
} from "./orchestrator.testkit.ts";

/** What a person may do to the thread around the moment its limit lands. */
const actions = {
  nothing: (_thread: Projection) => Effect.void,
  stops: (thread: Projection) =>
    Orchestrator.OrchestratorV2.use((orchestrator) =>
      orchestrator.dispatch({
        type: "run.interrupt",
        commandId: CommandId.make("stop"),
        threadId: THREAD,
        runId: thread.runs[0]!.id,
      }),
    ),
  settles: (_thread: Projection) =>
    Orchestrator.OrchestratorV2.use((orchestrator) =>
      orchestrator.dispatch({
        type: "thread.settle",
        commandId: CommandId.make("settle"),
        threadId: THREAD,
      }),
    ),
};

it.effect.each([
  { isOn: true, before: "nothing", after: "nothing", accounts: [FIRST, SECOND] },
  { isOn: false, before: "nothing", after: "nothing", accounts: [FIRST] },
  { isOn: true, before: "stops", after: "nothing", accounts: [FIRST] },
  { isOn: true, before: "nothing", after: "settles", accounts: [FIRST] },
] as const)(
  "switching $isOn, a person $before before the limit and $after after it: $accounts",
  ({ isOn, before, after, accounts }) =>
    Effect.gen(function* () {
      const { cwd, turns, work, layer } = yield* makeApp(layerWorkers, isOn);
      yield* Effect.gen(function* () {
        const orchestrator = yield* Orchestrator.OrchestratorV2;
        const thread = orchestrator.getThreadProjection(THREAD);
        yield* startThread(cwd);
        yield* drain;
        yield* waitFor(THREAD, isRunning);
        yield* actions[before](yield* thread);
        yield* hitLimit(turns[0]!);
        yield* drain;
        yield* actions[after](yield* thread);

        const look = work.get("autopilot")!;
        yield* look;
        yield* drain;
        // The second look finds the thread running and leaves it alone.
        yield* look;
        yield* drain;

        assert.deepEqual(yield* accountsUsed(THREAD), [...accounts]);
        assert.lengthOf(turns, accounts.length);
        const written = JSON.stringify((yield* thread).turnItems);
        const hasMoved = accounts.length === 2;
        assert.equal(written.includes("Work reached its limit. Continuing with Home."), hasMoved);
      }).pipe(Effect.provide(layer));
    }),
);

it.effect.each([
  { parent: "waits", accounts: [FIRST, SECOND] },
  { parent: "is archived", accounts: [FIRST] },
  { parent: "is archived once an account is chosen", accounts: [FIRST] },
] as const)("a subagent at its limit whose parent $parent runs on $accounts", (row) =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(layerWorkers, true);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* startThread(cwd);
      yield* drain;
      yield* waitFor(THREAD, isRunning);
      const [run] = (yield* orchestrator.getThreadProjection(THREAD)).runs;
      yield* orchestrator.dispatch({
        type: "delegated_task.request",
        commandId: CommandId.make("delegate"),
        parentThreadId: THREAD,
        parentRunId: run!.id,
        parentNodeId: run!.rootNodeId!,
        task: "Review the change",
        modelSelection: { instanceId: FIRST, model: MODEL },
        runtimeMode: "full-access",
        interactionMode: "default",
        completionWake: "always",
        createdBy: "agent",
        creationSource: "mcp",
      });
      yield* drain;
      const child = turns.find(({ turn }) => turn.threadId !== THREAD)!;
      yield* hitLimit(child);
      yield* drain;
      const archive = orchestrator
        .dispatch({
          type: "thread.archive",
          commandId: CommandId.make("archive"),
          threadId: THREAD,
        })
        .pipe(
          Effect.andThen(answerStop(turns[0]!)),
          Effect.provideService(Orchestrator.OrchestratorV2, orchestrator),
          Effect.orDie,
        );
      if (row.parent === "is archived") yield* archive;
      if (row.parent === "is archived once an account is chosen") accounts.afterRead = archive;
      yield* work.get("autopilot")!;
      yield* drain;

      assert.deepEqual(yield* accountsUsed(child.turn.threadId), [...row.accounts]);
      const [task] = (yield* orchestrator.getThreadProjection(THREAD)).subagents;
      if (row.parent === "waits") assert.equal(task?.status, "running");
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a thread stays when its resuming is cancelled just after an account was chosen", () =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(layerWorkers, true);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* startThread(cwd);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      const { runs } = yield* orchestrator.getThreadProjection(THREAD);
      const { usageLimitResetAt } = (yield* orchestrator.getThreadShell(THREAD))!;
      accounts.afterRead = orchestrator
        .dispatch({
          type: "thread.metadata.update",
          commandId: CommandId.make("cancel"),
          threadId: THREAD,
          limitRecovery: { runId: runs[0]!.id, resetAt: usageLimitResetAt!, autoResume: false },
        })
        .pipe(Effect.asVoid, Effect.orDie);
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [FIRST]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a thread moves although it was already set to resume at the refill", () =>
  Effect.gen(function* () {
    const { cwd, turns, work, layer } = yield* makeApp(layerWorkers, true);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* startThread(cwd);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      const { runs } = yield* orchestrator.getThreadProjection(THREAD);
      const { usageLimitResetAt } = (yield* orchestrator.getThreadShell(THREAD))!;
      // As upstream's recovery does it when it looks before autopilot.
      yield* orchestrator.autoArmLimitRecovery({
        commandId: CommandId.make("arm"),
        threadId: THREAD,
        limitRecovery: { runId: runs[0]!.id, resetAt: usageLimitResetAt!, autoResume: true },
      });
      const { limitRecovery } = (yield* orchestrator.getThreadProjection(THREAD)).thread;
      assert.isTrue(limitRecovery?.autoResume);
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [FIRST, SECOND]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a message that waits goes along to the new account, with its own settings", () =>
  Effect.gen(function* () {
    const { cwd, turns, work, layer } = yield* makeApp(layerWorkers, true);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* startThread(cwd);
      yield* drain;
      yield* waitFor(THREAD, isRunning);
      const options = [{ id: "effort", value: "high" }];
      yield* orchestrator.dispatch({
        type: "message.dispatch",
        commandId: CommandId.make("later"),
        threadId: THREAD,
        messageId: MessageId.make("message:later"),
        text: "Then the docs",
        attachments: [],
        modelSelection: { instanceId: FIRST, model: MODEL, options },
        dispatchMode: { type: "queue_after_active" },
        createdBy: "user",
        creationSource: "web",
      });
      yield* hitLimit(turns[0]!);
      yield* drain;
      yield* work.get("autopilot")!;
      yield* drain;
      yield* finish(turns[1]!);
      yield* drain;
      yield* waitFor(THREAD, ({ runs }) => runs.every(({ status }) => status !== "queued"));
      yield* drain;
      assert.lengthOf(turns, 3);
      assert.deepEqual(turns[2]!.turn.modelSelection, {
        instanceId: SECOND,
        model: MODEL,
        options,
      });
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a thread stays when the chosen account stops offering its model", () =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(layerWorkers, true);
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      accounts.afterRead = Effect.sync(() => {
        accounts.list = [provider(FIRST, "Work"), provider(SECOND, "Home", "claude-other")];
      });
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [FIRST]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect.each([
  { canPlan: true, accounts: [FIRST, SECOND] },
  { canPlan: false, accounts: [FIRST] },
] as const)("a thread that plans, and a second account that can plan: $canPlan", (row) =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(layerWorkers, true);
    accounts.list = [
      provider(FIRST, "Work"),
      { ...provider(SECOND, "Home"), showInteractionModeToggle: row.canPlan },
    ];
    yield* Effect.gen(function* () {
      yield* startThread(cwd, "plan");
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [...row.accounts]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect.each([
  { companies: {}, accounts: [FIRST] },
  { companies: { switchProvidersAtLimit: false }, accounts: [FIRST] },
  { companies: { switchProvidersAtLimit: true }, accounts: [FIRST, OTHER] },
] as const)("with $companies and only another company left, it runs on $accounts", (row) =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(layerWorkers, true, row.companies);
    accounts.list = [
      provider(FIRST, "Work"),
      { ...provider(OTHER, "Other"), driver: OTHER_DRIVER },
    ];
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [...row.accounts]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect.each([
  { to: OTHER, driver: OTHER_DRIVER, accounts: true, companies: false },
  { to: SECOND, driver: DRIVER, accounts: false, companies: true },
])("a thread stays when moving to $to was turned off after it was chosen", (row) =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(
      layerWorkers,
      row.accounts,
      { switchProvidersAtLimit: row.companies },
      { switchAccountsAtLimit: true, switchProvidersAtLimit: true },
    );
    accounts.list = [provider(FIRST, "Work"), { ...provider(row.to, "Next"), driver: row.driver }];
    yield* Effect.gen(function* () {
      yield* startThread(cwd);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [FIRST]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("a person moves a thread by hand although nothing may move by itself", () =>
  Effect.gen(function* () {
    const { cwd, turns, layer } = yield* makeApp(layerWorkers, false);
    yield* Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      yield* startThread(cwd);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      const { runs } = yield* orchestrator.getThreadProjection(THREAD);
      yield* orchestrator.dispatch({
        type: "message.dispatch",
        commandId: CommandId.make("by-hand"),
        threadId: THREAD,
        messageId: MessageId.make("message:by-hand"),
        manualContinuationOfRunId: runs[0]!.id,
        modelSelection: { instanceId: OTHER, model: MODEL },
        text: "",
        attachments: [],
        dispatchMode: { type: "start_immediately" },
        createdBy: "user",
        creationSource: "web",
      });
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [FIRST, OTHER]);
    }).pipe(Effect.provide(layer));
  }),
);

it.effect.each([
  { folder: "of its own", keys: {}, isHandedOver: true },
  {
    folder: "that both share",
    keys: { [OTHER]: "codex:home", [OTHER_SECOND]: "codex:home" },
    isHandedOver: false,
  },
])("a Codex thread goes on with a second account and a folder $folder, before Claude", (row) =>
  Effect.gen(function* () {
    const { cwd, turns, work, accounts, layer } = yield* makeApp(
      layerWorkers,
      true,
      { switchProvidersAtLimit: true },
      {},
      row.keys,
    );
    accounts.list = [
      provider(FIRST, "Claude"),
      { ...provider(OTHER, "Work"), driver: OTHER_DRIVER },
      { ...provider(OTHER_SECOND, "Home"), driver: OTHER_DRIVER },
    ];
    yield* Effect.gen(function* () {
      yield* startThread(cwd, "default", OTHER);
      yield* drain;
      yield* hitLimit(turns[0]!);
      yield* drain;
      yield* work.get("autopilot")!;
      yield* drain;
      assert.deepEqual(yield* accountsUsed(THREAD), [OTHER, OTHER_SECOND]);
      const { message, modelSelection, resume } = turns[1]!.turn;
      assert.deepEqual(modelSelection, { instanceId: OTHER_SECOND, model: MODEL });
      // Its own folder has no conversation yet, so it gets what was said; a shared one is resumed.
      assert.equal(message.text.includes("Fix the build"), row.isHandedOver);
      assert.equal(resume === true, !row.isHandedOver);
    }).pipe(Effect.provide(layer));
  }),
);
