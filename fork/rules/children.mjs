// The hooks for an agent's own subagents; see `apps/server/src/fork/children`.
import { anchored } from "./identity-edits.mjs";

const CODEX = "apps/server/src/orchestration-v2/Adapters/CodexAdapter.ts";
const CODEX_TEST = "apps/server/src/orchestration-v2/Adapters/CodexAdapter.test.ts";
const START = "apps/server/src/orchestration-v2/ProviderTurnStartService.ts";
const CODEX_IMPORT =
  'import { getModelSelectionStringOptionValue, modelSelectionsEqual } from "@t3tools/shared/model";\n';
const CODEX_NEXT =
  '          respondToRuntimeRequest: Effect.fn("CodexAdapter.respondToRuntimeRequest")(\n';
const START_IMPORT = 'import * as ServerConfig from "../config.ts";\n';
const START_LAST = "        scheduledContext,\n      ]\n";
const TEST_NEXT =
  '  it.effect("keeps an outliving subagent open until Codex confirms Stop", () =>\n';

const STOP_TEST = `  it.effect("stops one child and what it started, and leaves the root and its sibling at work", () =>
    Effect.gen(function* () {
      const { harness, thread, controller, continuationRequests } = yield* openCodexHarness({
        scenario: "codex-stop-one-child",
        client: {
          onTurnStart: ({ threadId, turnId, controller }) =>
            Effect.gen(function* () {
              for (const name of ["one", "two"])
                yield* controller.emitSubagentStarted({
                  parentThreadId: threadId,
                  parentTurnId: turnId,
                  childThreadId: \`native-\${name}\`,
                  childTurnId: \`turn-\${name}\`,
                  agentPath: \`/root/\${name}\`,
                });
              yield* controller.emitSubagentStarted({
                parentThreadId: "native-one",
                parentTurnId: "turn-one",
                childThreadId: "native-nested",
                childTurnId: "turn-nested",
                agentPath: "/root/one/nested",
              });
            }),
          onTurnInterrupt: ({ threadId, turnId, controller }) =>
            controller.completeTurn({ threadId, turnId, status: "interrupted" }),
        },
      });
      const running = yield* thread.startTurn("Spawn two.");
      yield* running.awaitStarted();
      yield* harness.awaitEventOf(
        "subagent.updated",
        (event) => event.subagent.title === "/root/one/nested",
      );
      const latest = (title: string) =>
        harness.subagents().findLast((subagent) => subagent.title === title);
      const nativeTaskId = latest("/root/one")?.nativeTaskRef?.nativeId ?? "";
      const stop = harness.session.stopSubagent!;
      yield* stop({
        providerThread: thread.currentProviderThread(),
        nativeTaskId,
        requestedAt: DateTime.makeUnsafe(-1),
      });
      const interrupted = () =>
        controller
          .requests()
          .filter(({ method }) => method === "turn/interrupt")
          .map(({ params }) => (params as { readonly turnId: string }).turnId);
      assert.isEmpty(interrupted());

      yield* stop({ providerThread: thread.currentProviderThread(), nativeTaskId });
      assert.sameMembers(interrupted(), ["turn-one", "turn-nested"]);
      assert.equal(latest("/root/one")?.status, "interrupted");
      assert.equal(latest("/root/one/nested")?.status, "interrupted");
      assert.equal(latest("/root/two")?.status, "running");
      assert.isEmpty(harness.eventsOf("turn.terminal"));
      assert.isEmpty(continuationRequests);

      const unknown = yield* Effect.result(
        stop({ providerThread: thread.currentProviderThread(), nativeTaskId: "nobody" }),
      );
      assert.equal(unknown._tag, "Failure");
    }).pipe(Effect.scoped, Effect.provide(layerAdapterTest)),
  );

`;

export const edits = [
  anchored(
    "children-lost-import",
    START,
    START_IMPORT,
    `${START_IMPORT}import { STOPPED, stoppedChildrenNote } from "../fork/children/adapters/lost.ts";\n`,
  ),
  // A model comes back with a handoff of what the other one did; an ordinary turn reads nothing.
  anchored(
    "children-lost",
    START,
    START_LAST,
    `        handoffs.length === 0 || compactionMessageIds().has(run.userMessageId)
          ? ""
          : stoppedChildrenNote(
              run,
              (yield* fullTurnRecords).runs,
              (yield* projectionStore.getThreadRecords(projection.thread.id, ["subagents"], {
                subagentStatuses: STOPPED,
              })).subagents,
            ),
${START_LAST}`,
  ),
  anchored(
    "children-stop-offered",
    "packages/contracts/src/orchestrationV2.ts",
    'new Set(["claudeAgent", "githubCopilot"])',
    'new Set(["claudeAgent", "codex", "githubCopilot"])',
  ),
  // Upstream's example of a provider without this Stop was Codex; Antigravity still has none.
  anchored(
    "children-stop-offered-test",
    "packages/client-runtime/src/state/threadSubagents.test.ts",
    'resolveSubagentStopTarget({ ...native, driver: ProviderDriverKind.make("codex") }),\n    ).toBeNull();',
    `resolveSubagentStopTarget({ ...native, driver: ProviderDriverKind.make("antigravity") }),
    ).toBeNull();
    expect(
      resolveSubagentStopTarget({ ...native, driver: ProviderDriverKind.make("codex") })?.kind,
    ).toBe("subagent");`,
  ),
  anchored(
    "children-stop-import",
    CODEX,
    CODEX_IMPORT,
    `${CODEX_IMPORT}import { stopChild } from "../../fork/children/adapters/stop.ts";\n`,
  ),
  anchored(
    "children-stop",
    CODEX,
    CODEX_NEXT,
    `          stopSubagent: (stopInput) =>
            Effect.all([Ref.get(subagentThreads), Ref.get(activeTurns)]).pipe(
              Effect.flatMap(([children, turns]) =>
                stopChild(stopInput, {
                  children: children.values(),
                  turns: turns.values(),
                  interrupt: runtime.interruptTurn,
                }),
              ),
            ),
${CODEX_NEXT}`,
  ),
  anchored("children-stop-test", CODEX_TEST, TEST_NEXT, `${STOP_TEST}${TEST_NEXT}`),
];
