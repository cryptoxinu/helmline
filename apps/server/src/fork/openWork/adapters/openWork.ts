import type {
  OrchestrationV2Subagent,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import type { ProjectionStoreV2Shape } from "../../../orchestration-v2/ProjectionStore.ts";

type TodoList = Extract<OrchestrationV2TurnItem, { readonly type: "todo_list" }>;

const MAX_STEPS = 60;
const MAX_TASKS = 40;
const MAX_CHARS = 160;
const LIVE = ["pending", "running", "waiting"] as const;

const oneLine = (text: string) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > MAX_CHARS ? `${line.slice(0, MAX_CHARS - 1)}…` : line;
};

function taskList({ threadId, id, steps }: TodoList): string[] {
  const open = steps.filter(({ status }) => status !== "completed");
  if (open.length === 0) return [];
  // The step at work comes first, so that a long list never cuts it off.
  const inOrder = [
    ...open.filter(({ status }) => status === "running"),
    ...open.filter(({ status }) => status === "pending"),
  ];
  const left = inOrder.length - MAX_STEPS;
  return [
    `Task list: ${steps.length - open.length} of ${steps.length} done. Open:`,
    ...inOrder.slice(0, MAX_STEPS).map(({ status, text }) => `- [${status}] ${oneLine(text)}`),
    ...(left > 0
      ? [`${left} more: t3_thread_read({threadId:"${threadId}",view:"activity",itemId:"${id}"})`]
      : []),
  ];
}

function delegates(subagents: ReadonlyArray<OrchestrationV2Subagent>): string[] {
  // A provider's own subagents end with its session; delegated ones are threads and go on.
  const live = subagents.filter(
    ({ origin, status }) =>
      origin === "app_owned" && LIVE.some((candidate) => candidate === status),
  );
  if (live.length === 0) return [];
  const left = live.length - MAX_TASKS;
  return [
    "Delegated tasks still at work. Their results come to this thread; do not start them again:",
    ...live
      .slice(0, MAX_TASKS)
      .map(({ id, title, prompt }) => `- ${oneLine(title ?? prompt)} (taskId ${id})`),
    ...(left > 0 ? [`${left} more.`] : []),
  ];
}

/** What the thread was in the middle of; empty when nothing is open. */
export function openWorkNote(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  subagents: ReadonlyArray<OrchestrationV2Subagent>,
): string {
  const list = items
    .filter((item): item is TodoList => item.type === "todo_list")
    .reduce<TodoList | undefined>(
      (latest, item) => (latest === undefined || item.ordinal >= latest.ordinal ? item : latest),
      undefined,
    );
  const lines = [...(list === undefined ? [] : taskList(list)), ...delegates(subagents)];
  if (lines.length === 0) return "";
  return [
    "Open work in this thread at the handoff. It is a record; the message below says what to do now.",
    ...lines,
  ].join("\n");
}

/** Read only for a turn that hands history over, never for an ordinary one. */
export const openWork = Effect.fn("fork.openWork")(function* (
  store: Pick<ProjectionStoreV2Shape, "getThreadRecords">,
  threadId: ThreadId,
) {
  return yield* store
    .getThreadRecords(threadId, ["turnItems", "subagents"], {
      turnItemTypes: ["todo_list"],
      subagentStatuses: LIVE,
    })
    .pipe(
      Effect.map(({ turnItems, subagents }) => openWorkNote(turnItems, subagents)),
      // The turn matters more than the note.
      Effect.catch((cause) =>
        Effect.logWarning("Open work was not read for the handoff", { threadId, cause }).pipe(
          Effect.as(""),
        ),
      ),
    );
});
