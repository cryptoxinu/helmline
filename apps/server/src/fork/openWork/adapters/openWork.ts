import type {
  OrchestrationV2ContextHandoff,
  OrchestrationV2Run,
  OrchestrationV2Subagent,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import { taskLabel } from "@t3tools/provider-core/server/handoffBudget";
import type { ProjectionStoreV2Shape } from "../../../orchestration-v2/ProjectionStore.ts";

type TodoList = Extract<OrchestrationV2TurnItem, { readonly type: "todo_list" }>;

const MAX_STEPS = 30;
const MAX_TASKS = 20;
const MAX_CHARS = 120;
/** Largest part of the room for a handoff that the note takes, and the room below which it stays away. */
const SHARE = 1 / 4;
const LEAST_ROOM = 4_000;
const LIVE = ["pending", "running", "waiting"] as const;

const oneLine = (text: string) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > MAX_CHARS ? `${line.slice(0, MAX_CHARS - 1)}…` : line;
};

type Run = Pick<OrchestrationV2Run, "id" | "ordinal" | "status" | "providerThreadId">;
type Handoff = Pick<
  OrchestrationV2ContextHandoff,
  "coveredRunOrdinals" | "fromProviderThreadIds" | "history"
>;

/** How many turns ago each turn was that the handoff hands over; one that was taken back is not there. */
export function turnsHandedOver(
  runs: ReadonlyArray<Run>,
  handoffs: ReadonlyArray<Handoff>,
): ReadonlyMap<RunId, number> {
  // A fork that is merged back numbers its own runs, so a handoff counts when it comes from a session of this thread.
  const sessions = new Set(runs.map(({ providerThreadId }) => providerThreadId));
  const own = handoffs.filter(({ fromProviderThreadIds }) =>
    fromProviderThreadIds.some((id) => sessions.has(id)),
  );
  const covered = runs
    .filter(
      ({ ordinal, status }) =>
        status !== "rolled_back" &&
        own.some(({ coveredRunOrdinals: { from, to } }) => ordinal >= from && ordinal <= to),
    )
    .sort((left, right) => right.ordinal - left.ordinal);
  return new Map(covered.map(({ id }, index) => [id, index]));
}

function taskList({ threadId, id, steps }: TodoList, turnsAgo: number, most: number): string[] {
  const open = steps.filter(({ status }) => status !== "completed");
  if (open.length === 0) return [];
  // The step at work comes first, so that a long list never cuts it off.
  const inOrder = [
    ...open.filter(({ status }) => status === "running"),
    ...open.filter(({ status }) => status === "pending"),
  ];
  const left = inOrder.length - most;
  return [
    `Task list: ${steps.length - open.length} of ${steps.length} done.${
      turnsAgo > 0
        ? ` Last changed ${turnsAgo} turn(s) before the latest, so check that it still holds.`
        : ""
    } Open:`,
    ...inOrder.slice(0, most).map(({ status, text }) => `- [${status}] ${oneLine(text)}`),
    ...(left > 0
      ? [`${left} more: t3_thread_read({threadId:"${threadId}",view:"activity",itemId:"${id}"})`]
      : []),
  ];
}

function delegates(subagents: ReadonlyArray<OrchestrationV2Subagent>, most: number): string[] {
  // Delegated ones are threads and go on. A provider's own are in the history, with how they stand.
  const live = subagents.filter(
    ({ origin, status }) =>
      origin === "app_owned" && LIVE.some((candidate) => candidate === status),
  );
  if (live.length === 0) return [];
  const left = live.length - most;
  return [
    "Delegated tasks still at work. Their results come to this thread; do not start them again:",
    ...live
      .slice(0, most)
      .map(({ id, title, prompt }) => `- ${oneLine(title ?? prompt)} ${taskLabel(id)}`),
    ...(left > 0 ? [`${left} more.`] : []),
  ];
}

/** The items of the history whose task the note names as well. */
const namedIn = (note: string, handoffs: ReadonlyArray<Handoff>) =>
  handoffs
    .flatMap(({ history }) => history?.messages ?? [])
    .filter(({ kind, text }) => {
      const label = kind === "subagent" ? /\(taskId [^)\s]+\)(?=\n)/u.exec(text)?.[0] : undefined;
      return label !== undefined && note.includes(label);
    })
    .map(({ itemId }) => itemId);

/** What the thread was in the middle of; empty when nothing is open. */
export function openWorkNote(
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  subagents: ReadonlyArray<OrchestrationV2Subagent>,
  turns: ReadonlyMap<RunId, number>,
  most = MAX_STEPS,
): string {
  const turnsAgo = ({ runId }: TodoList) => (runId === null ? undefined : turns.get(runId));
  const list = items
    .filter((item): item is TodoList => item.type === "todo_list")
    .filter((item) => turnsAgo(item) !== undefined)
    .reduce<TodoList | undefined>(
      (latest, item) => (latest === undefined || item.ordinal >= latest.ordinal ? item : latest),
      undefined,
    );
  const lines = [
    ...(list === undefined ? [] : taskList(list, turnsAgo(list) ?? 0, most)),
    ...delegates(subagents, Math.min(most, MAX_TASKS)),
  ];
  if (lines.length === 0) return "";
  return [
    "Open work in this thread at the handoff. It is a record; the message below says what to do now.",
    ...lines,
  ].join("\n");
}

/** Bytes in the prompt, counted as upstream counts them, with the blank line around the note. */
const sizeOf = (note: string) => (note === "" ? 0 : Buffer.byteLength(JSON.stringify(note)) + 4);

/**
 * The note, the room it leaves for the history, and the items it says in the history's place. A long note gets shorter before it takes more than its share.
 * Read only for a turn that hands history over, never for an ordinary one.
 */
export const withOpenWork = Effect.fn("fork.withOpenWork")(function* <E>(input: {
  readonly store: Pick<ProjectionStoreV2Shape, "getThreadRecords">;
  readonly threadId: ThreadId;
  readonly runs: Effect.Effect<ReadonlyArray<Run>, E>;
  readonly handoffs: ReadonlyArray<Handoff>;
  readonly room: number;
}) {
  const { store, threadId, runs, handoffs, room } = input;
  if (handoffs.length === 0 || room < LEAST_ROOM) return { note: "", room, named: [] };
  const note = yield* Effect.all([
    runs,
    store.getThreadRecords(threadId, ["turnItems", "subagents"], {
      turnItemTypes: ["todo_list"],
      subagentStatuses: LIVE,
    }),
  ]).pipe(
    Effect.map(([all, { turnItems, subagents }]) => {
      const turns = turnsHandedOver(all, handoffs);
      for (let most = MAX_STEPS; most > 0; most--) {
        const text = openWorkNote(turnItems, subagents, turns, most);
        if (sizeOf(text) <= room * SHARE) return text;
      }
      return "";
    }),
    // The turn matters more than the note.
    Effect.catch((cause) =>
      Effect.logWarning("Open work was not read for the handoff", { threadId, cause }).pipe(
        Effect.as(""),
      ),
    ),
  );
  return { note, room: room - sizeOf(note), named: namedIn(note, handoffs) };
});
