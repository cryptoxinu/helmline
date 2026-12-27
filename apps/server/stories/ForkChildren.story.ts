import { assert, describe, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { Provider, Story, Thread } from "../testkit/story/Story.ts";

describe("Spec: the agent's own subagents across a switch", () => {
  const codexModel = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
  const claudeModel = { instanceId: ProviderInstanceId.make("claude"), model: "claude-sonnet-4-6" };
  const story = Story.make({
    name: "fork-children",
    defaultModel: codexModel,
    providers: { codex: { driver: "codex" }, claude: { driver: "claudeAgent" } },
  });
  const { codex, claude } = story.providers;
  const toClaude = { provider: claude, model: claudeModel.model };
  const toCodex = { provider: codex, model: codexModel.model };

  it.effect("names the children a switch stopped to the next model, once to each", () => {
    const t = Thread.ref("children-switch");
    const done = Thread.ref("finished-child");
    const lost = Thread.ref("launch-review");
    return story(
      Story.runningTurn(t, "review the launch"),
      Story.emit(Provider.nativeChild(t, { child: done, status: "completed", result: "Fine" })),
      Story.emit(Provider.nativeChild(t, { child: lost, status: "running" })),
      Story.emit(Provider.turnCompleted(t, { childTurnsContinue: true })),
      Story.when(Thread.switchProvider(t, claudeModel)),
      Story.when(Thread.send(t, "go on")),
      Story.call(codex.unloadThread, { threadId: t }),
      Story.succeed(codex.unloadThread),
      Story.turnStarts(
        t,
        /^(?![\s\S]*subagent: finished-child)[\s\S]*did not finish[\s\S]*subagent: [^\n]*launch-review[\s\S]*go on/,
        toClaude,
      ),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.send(t, "and then")),
      Story.turnStarts(t, /^(?![\s\S]*did not finish)[\s\S]*and then/, toClaude),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.switchProvider(t, codexModel)),
      Story.when(Thread.send(t, "back again")),
      Story.call(claude.unloadThread, { threadId: t }),
      Story.succeed(claude.unloadThread),
      Story.turnStarts(t, /did not finish[\s\S]*launch-review[\s\S]*back again/, toCodex),
      Story.emit(Provider.turnCompleted(t)),
      Story.projection(t, ({ subagents }) => {
        assert.lengthOf(subagents, 2);
      }),
    );
  });

  it.effect("says nothing about children when all of them finished", () => {
    const t = Thread.ref("children-finished");
    const done = Thread.ref("finished-only");
    return story(
      Story.runningTurn(t, "look around"),
      Story.emit(Provider.nativeChild(t, { child: done, status: "completed", result: "Fine" })),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.switchProvider(t, claudeModel)),
      Story.when(Thread.send(t, "go on")),
      Story.call(codex.unloadThread, { threadId: t }),
      Story.succeed(codex.unloadThread),
      Story.turnStarts(t, /^(?![\s\S]*did not finish)[\s\S]*go on/, toClaude),
      Story.emit(Provider.turnCompleted(t)),
    );
  });
});
