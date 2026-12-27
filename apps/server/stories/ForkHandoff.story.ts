import { describe, it } from "@effect/vitest";
import { NodeId, PlanId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { Provider, Story, Thread } from "../testkit/story/Story.ts";

const codexModel = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
const claudeModel = { instanceId: ProviderInstanceId.make("claude"), model: "claude-sonnet-4-6" };
const story = Story.make({
  name: "fork-handoff",
  defaultModel: codexModel,
  providers: { codex: { driver: "codex" }, claude: { driver: "claudeAgent" } },
});
const { codex, claude } = story.providers;

describe("Spec: what a handoff carries", () => {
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

describe("Spec: how much a handoff carries", () => {
  it.effect("stays within the room of a nearly full session, with the open work counted in", () => {
    const t = Thread.ref("handoff-nearly-full");
    return story(
      Story.runningTurn(t, "move every screen"),
      Story.emit(Provider.contextUsage(t, { usedTokens: 247_850, maxTokens: 272_000 })),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.switchProvider(t, claudeModel)),
      Story.when(Thread.send(t, "go on")),
      Story.call(codex.unloadThread, { threadId: t }),
      Story.succeed(codex.unloadThread),
      Story.turnStarts(t, /go on/, { provider: claude, model: "claude-sonnet-4-6" }),
      Story.emit(
        Provider.turnItem(t, {
          id: "list",
          status: "completed",
          type: "todo_list",
          planId: PlanId.make("plan:list"),
          steps: Array.from({ length: 60 }, (_, n) => ({
            id: String(n),
            text: `Move screen ${n} ${"and its tests ".repeat(8)}`,
            status: "pending" as const,
          })),
        }),
      ),
      ...["a", "b", "c", "d"].map((part) =>
        Story.emit(Provider.assistantMessage(t, part.repeat(1_700))),
      ),
      Story.emit(Provider.turnCompleted(t)),
      Story.when(Thread.switchProvider(t, codexModel)),
      Story.when(Thread.send(t, "check it")),
      Story.call(claude.unloadThread, { threadId: t }),
      Story.succeed(claude.unloadThread),
      // 272 000 less what is used, 16 000 for work and the message leaves about 8 100 bytes.
      Story.turnStarts(
        t,
        /^(?=[\s\S]*d{1700}[\s\S]*Open work in this thread[\s\S]*Move screen 0 )[\s\S]{0,8200}$/,
        { provider: codex, model: "gpt-5.4" },
      ),
      Story.emit(Provider.turnCompleted(t)),
    );
  });
});
