import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, it } from "@effect/vitest";
import { Provider, Story, Thread } from "../testkit/story/Story.ts";

describe("Spec: an agent's own subagents across a switch", () => {
  const codexModel = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
  const claudeModel = { instanceId: ProviderInstanceId.make("claude"), model: "claude-sonnet-4-6" };
  // Claude's session closes at a switch and ends its children. Codex's process is shared, and
  // upstream leaves a child at work in it running.
  const story = Story.make({
    name: "fork-children",
    defaultModel: claudeModel,
    providers: {
      codex: { driver: "codex", backgroundTasksEndWithProcess: true },
      claude: {
        driver: "claudeAgent",
        backgroundTasksEndWithProcess: true,
        capabilities: { sessions: { supportsMultipleProviderThreadsPerSession: false } },
      },
    },
  });
  const { codex, claude } = story.providers;
  const toClaude = { provider: claude, model: claudeModel.model };
  const toCodex = { provider: codex, model: codexModel.model };
  const noNote = (text: string) =>
    new RegExp(`^(?![\\s\\S]*of yours were stopped)[\\s\\S]*${text}`);

  it.effect("names a returning model's stopped children, once, and not the finished one", () => {
    const t = Thread.ref("children-switch");
    const done = Thread.ref("finished-child");
    const lost = Thread.ref("launch-review");
    return story(
      Story.runningTurn(t, "review the launch"),
      Story.emit(Provider.nativeChild(t, { child: done, status: "completed", result: "Fine" })),
      Story.emit(Provider.nativeChild(t, { child: lost, status: "running" })),
      Story.emit(Provider.turnCompleted(t, { childTurnsContinue: true })),
      Story.when(Thread.switchProvider(t, codexModel)),
      Story.when(Thread.send(t, "go on")),
      Story.turnStarts(t, noNote("go on"), toCodex),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.switchProvider(t, claudeModel)),
      Story.when(Thread.send(t, "back again")),
      Story.call(codex.unloadThread, { threadId: t }),
      Story.succeed(codex.unloadThread),
      Story.turnStarts(
        t,
        /^(?![\s\S]*- [^\n]*finished-child)[\s\S]*of yours were stopped[\s\S]*- [^\n]*launch-review[\s\S]*back again/,
        toClaude,
      ),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.send(t, "and then")),
      Story.turnStarts(t, noNote("and then"), toClaude),
      Story.emit(Provider.turnCompleted(t)),
    );
  });

  it.effect("does not call a Codex child stopped that still runs in the shared process", () => {
    const t = Thread.ref("children-alive");
    const alive = Thread.ref("still-at-work");
    return story(
      Story.when(Thread.create(t, { modelSelection: codexModel })),
      Story.when(Thread.send(t, "look around")),
      Story.turnStarts(t, "look around", toCodex),
      Story.emit(Provider.nativeChild(t, { child: alive, status: "running" })),
      Story.emit(Provider.turnCompleted(t, { childTurnsContinue: true })),
      Story.when(Thread.switchProvider(t, claudeModel)),
      Story.when(Thread.send(t, "go on")),
      Story.call(codex.unloadThread, { threadId: t }),
      Story.succeed(codex.unloadThread),
      Story.turnStarts(t, noNote("go on"), toClaude),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.switchProvider(t, codexModel)),
      Story.when(Thread.send(t, "back again")),
      Story.turnStarts(t, noNote("back again"), toCodex),
      Story.emit(Provider.turnCompleted(t)),
    );
  });
});
