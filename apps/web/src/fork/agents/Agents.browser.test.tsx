import { ThreadId, EnvironmentId, RunId } from "@t3tools/contracts/baseSchemas";
import type { LegendListRef } from "@legendapp/list/react";
import * as Atom from "effect/reactivity/Atom";
import { createRef, type ComponentProps } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";
import { MessagesTimeline } from "../../components/chat/MessagesTimeline";
import { ThreadNow } from "../../components/chat/ThreadNow";
import { backgroundWorkNowItems } from "../../components/chat/ThreadActivityBanners";
import { environmentThreadDetails } from "../../state/threads";

type Props = ComponentProps<typeof MessagesTimeline>;
type Entry = Props["timelineEntries"][number];

const MAC = EnvironmentId.make("mac");
const RUN = RunId.make("run-1");
const AT = "2026-03-17T19:12:28.000Z";
const COMPOSER = 160;

const message = (id: string, role: "user" | "assistant", text = id) =>
  ({
    kind: "message",
    id,
    createdAt: AT,
    message: { id, role, text, runId: RUN, streaming: false, createdAt: AT, updatedAt: AT },
  }) as unknown as Entry;

const agent = (id: string, status = "running") => ({
  position: 0,
  visibility: "local",
  sourceThreadId: "thread",
  sourceItemId: id,
  item: {
    id,
    type: "subagent",
    threadId: "thread",
    runId: RUN,
    ordinal: 0,
    status,
    title: `Agent ${id}`,
    startedAt: null,
    completedAt: null,
    updatedAt: {},
    subagentId: id,
    origin: "app_owned",
    driver: "codex",
    providerInstanceId: "codex",
    childThreadId: `${id}-thread`,
    prompt: `Look at ${id}`,
    result: null,
  },
});

const started = (one: ReturnType<typeof agent>) =>
  ({ kind: "event", id: one.item.id, createdAt: AT, projectedItem: one }) as unknown as Entry;

const words = "A long answer that fills the screen. ".repeat(60);

async function show(agents: ReadonlyArray<ReturnType<typeof agent>>, more: Partial<Props> = {}) {
  vi.spyOn(environmentThreadDetails, "threadAtom").mockReturnValue(
    Atom.make({
      projection: { subagents: [], turnItems: agents.map(({ item }) => item) },
    }) as never,
  );
  await page.viewport(1000, 800);
  const container = document.createElement("div");
  container.style.cssText =
    "position: relative; height: 700px; width: 900px; display: flex; flex-direction: column;";
  const props: Props = {
    isWorking: true,
    runningRunId: RUN,
    listRef: createRef<LegendListRef | null>(),
    latestRun: null,
    turnDiffSummaries: [],
    runs: [],
    routeThreadKey: `mac:thread-${Math.random().toString(36).slice(2)}`,
    onOpenThread: () => {},
    onForkFromRun: async () => {},
    supportsConversationRollback: false,
    onRevertToTurnCount: () => {},
    isRevertingCheckpoint: false,
    onImageExpand: () => {},
    activeThreadEnvironmentId: MAC,
    markdownCwd: undefined,
    resolvedTheme: "light",
    timestampFormat: "locale",
    workspaceRoot: undefined,
    anchorMessageId: null,
    onAnchorReady: () => {},
    onAnchorSizeChanged: () => {},
    contentInsetEndAdjustment: COMPOSER,
    emptyPlaceholderInset: 0,
    liveFollowEnabled: false,
    onIsAtEndChange: () => {},
    timelineEntries: [
      message("ask", "user"),
      ...agents.map(started),
      message("answer", "assistant", words),
      message("steer", "user", "And how is it going?"),
    ],
    ...more,
  };
  return render(<MessagesTimeline {...props} />, { container });
}

it("lists the agents at work where their number is, also after a message sent meanwhile", async () => {
  const onOpenThread = vi.fn();
  const ids = ["a", "b", "c", "d", "e"];
  await using _screen = await show([...ids.map((id) => agent(id)), agent("done", "completed")], {
    onOpenThread,
  });
  await page.getByRole("button", { name: "5 active agents" }).click();
  const list = page.getByRole("dialog", { name: "Active agents" });
  for (const id of ids) await expect.element(list.getByText(`Agent ${id}`)).toBeInViewport();
  await expect.element(list.getByText("Agent done")).not.toBeInTheDocument();
  await list.getByRole("button", { name: "Open subagent: Agent d" }).click();
  expect(onOpenThread).toHaveBeenCalledWith("d-thread", undefined, "primary");
});

it("shows what Details opens above the message box", async () => {
  const { background } = backgroundWorkNowItems({
    environmentId: MAC,
    threadId: ThreadId.make("thread"),
    locale: undefined,
    tasks: Array.from({ length: 13 }, (_, index) => ({
      taskId: `monitor-${index}`,
      kind: "monitor" as const,
      description: `Watch build ${index}`,
      command: `tail -f build-${index}.log`,
    })),
    turnItems: [],
    stopDisabled: false,
    stopping: false,
    onStop: async () => {},
    onOpenThread: () => {},
  });
  await using screen = await show([], {
    footer: <ThreadNow attention={null} goal={null} work={background} />,
  });
  await vi.waitFor(() => expect(screen.container.textContent).toContain("13 monitors"));
  const details = page.getByRole("button", { name: "Details", exact: true });
  const list = screen.container.querySelector<HTMLElement>(".messages-timeline-scroll")!;
  await vi.waitFor(() => {
    list.scrollTop = list.scrollHeight;
    expect(details.element().getBoundingClientRect().bottom).toBeLessThan(
      screen.container.getBoundingClientRect().bottom - COMPOSER,
    );
  });
  await details.click();
  const panel = page.getByRole("region", { name: "Background work" });
  await expect.element(panel).toBeInTheDocument();
  await vi.waitFor(() => {
    const { bottom, height } = panel.element().getBoundingClientRect();
    expect(height).toBeGreaterThan(200);
    expect(bottom).toBeLessThanOrEqual(screen.container.getBoundingClientRect().bottom - COMPOSER);
  });
});
