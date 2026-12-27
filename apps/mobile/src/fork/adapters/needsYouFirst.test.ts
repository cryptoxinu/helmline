import {
  buildThreadListItems,
  buildThreadListRowItems,
} from "@t3tools/client-runtime/state/thread-list";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { factsOf, threadKey } from "@t3tools/fork-core/adapters/threads";
import { bucketOf } from "@t3tools/fork-core/threads";
import { expect, it } from "vite-plus/test";

import type { ThreadListRowItem } from "../../features/threads/threadList";
import { makeThreadShellFixture } from "../../test-fixtures";
import { needsYouFirst, titleOf } from "./needsYouFirst";

const NOW = "2026-06-02T00:00:00.000Z";
const crew = { id: "crew", name: "Crew" };
const modelSelection = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
const thread = (id: string, more: Partial<EnvironmentThreadShell> = {}) =>
  makeThreadShellFixture({ id: ThreadId.make(id), title: id, modelSelection, ...more });
const asks = { hasPendingApprovals: true } as const;

/** T3's own rows for these threads, as its Home builds them. */
function rowsOf(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  toggled: ReadonlyArray<string> = [],
) {
  const layout = buildThreadListItems({
    threads,
    environmentId: null,
    searchQuery: "",
    now: NOW,
    workingShelfEnabled: true,
    workingShelfExpanded: true,
    toggledGroupKeys: new Set(toggled),
  });
  return buildThreadListRowItems({
    ...layout,
    pendingTasks: [],
    workingShelfEnabled: true,
    workingShelfExpanded: true,
  }) as ThreadListRowItem[];
}

const needed = (threads: ReadonlyArray<EnvironmentThreadShell>) =>
  new Set(
    threads
      .filter((one) => bucketOf(factsOf(one, null, NOW)) === "needsYou")
      .map((one) => threadKey(one)),
  );

const words = (rows: ReadonlyArray<ThreadListRowItem>) =>
  rows.map((row) =>
    row.type === "list-thread"
      ? row.item.thread.id
      : (titleOf(row)?.name ?? (row.type === "list-group" ? row.heading.group.name : row.type)),
  );

it("puts what needs the person on top and leaves the rest in T3's order", () => {
  const threads = [
    thread("pinned", { pinnedAt: "2026-06-01T00:00:00.000Z" }),
    thread("idle"),
    thread("asks", asks),
    thread("question", { hasPendingUserInput: true }),
    thread("done", { settledOverride: "settled", settledAt: "2026-06-01T00:00:00.000Z" }),
  ];
  const before = rowsOf(threads);
  const after = needsYouFirst(before, needed(threads));
  const rest = words(before).filter((id) => id !== "asks" && id !== "question");
  expect(words(after).slice(0, 1)).toEqual(["Needs you"]);
  expect(words(after).slice(1, 3).toSorted()).toEqual(["asks", "question"]);
  expect(words(after).slice(3)).toEqual(["Other threads", ...rest]);
  expect(titleOf(after[0]!)?.count).toBe(2);
});

it("is T3's list, untouched, while nothing needs the person", () => {
  const rows = rowsOf([thread("a"), thread("b")]);
  expect(needsYouFirst(rows, new Set())).toBe(rows);
});

it("moves a group as one, also while it is folded", () => {
  const threads = [
    thread("alone"),
    thread("first", { group: crew }),
    thread("second", { group: crew, ...asks }),
  ];
  const open = needsYouFirst(rowsOf(threads), needed(threads));
  expect(words(open).slice(0, 2)).toEqual(["Needs you", "Crew"]);
  expect(words(open).slice(2, 4).toSorted()).toEqual(["first", "second"]);
  expect(words(open).slice(4)).toEqual(["Other threads", "alone"]);
  const folded = rowsOf(threads, [crew.id]);
  expect(words(needsYouFirst(folded, needed(threads)))).toEqual([
    "Needs you",
    "Crew",
    "Other threads",
    "alone",
  ]);
});

it("keeps every one of 600 rows once, and those that did not move as the same objects", () => {
  const threads = Array.from({ length: 600 }, (_, index) =>
    thread(`t${index}`, index % 50 === 7 ? asks : {}),
  );
  const before = rowsOf(threads);
  const after = needsYouFirst(before, needed(threads));
  const keys = after.map(({ key }) => key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys.filter((key) => before.some((row) => row.key === key))).toHaveLength(before.length);
  const known = new Set<unknown>(before);
  expect(after.filter((row) => known.has(row)).length).toBeGreaterThan(570);
});
