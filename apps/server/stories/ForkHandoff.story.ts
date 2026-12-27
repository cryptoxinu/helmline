import { describe, it } from "@effect/vitest";
import { NodeId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { Provider, Story, Thread } from "../testkit/story/Story.ts";

describe("Spec: what a handoff carries", () => {
  const codexModel = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
  const claudeModel = { instanceId: ProviderInstanceId.make("claude"), model: "claude-sonnet-4-6" };
  const story = Story.make({
    name: "fork-handoff",
    defaultModel: codexModel,
    providers: { codex: { driver: "codex" }, claude: { driver: "claudeAgent" } },
  });
  const { codex, claude } = story.providers;

  it.effect("names stopped children, reports and files once, and not again on the way back", () => {
    const t = Thread.ref("handoff-children");
    const child = (id: string, status: "interrupted" | "completed", result: string | null) =>
      Provider.turnItem(t, {
        id,
        status,
        type: "subagent",
        subagentId: NodeId.make(`node:${id}`),
        origin: "provider_native",
        driver: ProviderDriverKind.make("codex"),
        providerInstanceId: codexModel.instanceId,
        childThreadId: null,
        prompt: `work for ${id}`,
        result,
      });
    return story(
      Story.runningTurn(t, "never touch the schema"),
      Story.emit(child("reviewer", "completed", "the lock is released twice")),
      Story.emit(child("migrator", "interrupted", null)),
      Story.emit(
        Provider.turnItem(t, {
          id: "edit",
          status: "completed",
          type: "file_change",
          fileName: "src/lock.ts",
        }),
      ),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.switchProvider(t, claudeModel)),
      Story.when(Thread.send(t, "go on")),
      Story.call(codex.unloadThread, { threadId: t }),
      Story.succeed(codex.unloadThread),
      Story.turnStarts(
        t,
        /Files changed, newest first, in src\/: lock\.ts[\s\S]*never touch the schema[\s\S]*Subagent: work for reviewer\nResult: the lock is released twice[\s\S]*status=interrupted[^\n]*\nSubagent: work for migrator\nNo result yet[\s\S]*go on/,
        { provider: claude, model: "claude-sonnet-4-6" },
      ),
      Story.emit(Provider.assistantMessage(t, "the lock is fixed")),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.switchProvider(t, codexModel)),
      Story.when(Thread.send(t, "check it")),
      Story.call(claude.unloadThread, { threadId: t }),
      Story.succeed(claude.unloadThread),
      Story.turnStarts(
        t,
        /^(?![\s\S]*(?:never touch the schema|migrator))[\s\S]*the lock is fixed[\s\S]*check it/,
        { provider: codex, model: "gpt-5.4" },
      ),
      Story.emit(Provider.turnCompleted(t)),
    );
  });
});
