// What we add to T3's list of threads: those that need the person come first, under a title.
import type { ThreadListRowItem } from "../../features/threads/threadList";

type Rows = ReadonlyArray<ThreadListRowItem>;
type Title = Extract<ThreadListRowItem, { type: "list-group" }>;

/** A title is a group's heading without a group, so that T3's list keeps and compares it like its own. */
const title = (id: string, name: string, count: number): Title => ({
  type: "list-group",
  key: `list-${id}`,
  heading: {
    key: id,
    group: { id, name },
    section: "active",
    count,
    partial: false,
    collapsed: false,
    active: false,
    dot: null,
    pullRequestCount: 0,
    sharedWakeAt: null,
    environmentIds: [],
    threadKeys: [],
  },
  sharedWakeLabelText: undefined,
});

const NEEDS_YOU = "needs-you";
const OTHERS = "other-threads";

/** The words of one of our titles, or null for a row of T3's. */
export function titleOf(row: { readonly type: string; readonly key: string }) {
  if (row.type !== "list-group") return null;
  const { heading } = row as Title;
  return heading.key === NEEDS_YOU || heading.key === OTHERS
    ? { name: heading.group.name, count: heading.key === NEEDS_YOU ? heading.count : null }
    : null;
}

const isShelf = ({ type }: ThreadListRowItem) =>
  type === "list-working-shelf" || type === "list-snoozed-shelf" || type === "list-settled-shelf";

/** A group stays together: its heading and the rows below it move as one. */
function blocksOf(rows: Rows): ReadonlyArray<Rows> {
  const blocks: ThreadListRowItem[][] = [];
  for (const row of rows) {
    const head = blocks.at(-1)?.[0];
    const isMember =
      row.type === "list-thread" &&
      head?.type === "list-group" &&
      row.item.thread.group?.id === head.heading.group.id;
    if (isMember) blocks.at(-1)!.push(row);
    else blocks.push([row]);
  }
  return blocks;
}

const keysIn = ([head]: Rows): ReadonlyArray<string> =>
  head?.type === "list-group"
    ? head.heading.threadKeys
    : head?.type === "list-thread"
      ? [`${head.item.thread.environmentId}:${head.item.thread.id}`]
      : [];

/** T3 draws a line below a row when another thread follows it. */
const withLines = (rows: Rows): ThreadListRowItem[] =>
  rows.map((row, index) => {
    if (row.type !== "list-thread" && row.type !== "list-pending") return row;
    const next = rows[index + 1];
    const showTrailingDivider =
      next?.type === "list-thread" || (next?.type === "list-pending" && !next.showPendingDivider);
    return showTrailingDivider === row.showTrailingDivider ? row : { ...row, showTrailingDivider };
  });

/**
 * T3's rows, with the threads that need the person moved to the top. The rest keeps T3's order, and
 * so do its shelves. Project folders stay whole: they mark a folder where something waits.
 * @param needed the threads that need the person, as `environment:thread`
 */
export function needsYouFirst(
  rows: ThreadListRowItem[],
  needed: ReadonlySet<string>,
): ThreadListRowItem[] {
  if (rows.some(({ type }) => type === "list-project-folder")) return rows;
  const shelf = rows.findIndex(isShelf);
  const end = shelf < 0 ? rows.length : shelf;
  const blocks = blocksOf(rows.slice(0, end));
  const isNeeded = (block: Rows) => keysIn(block).some((key) => needed.has(key));
  const first = blocks.filter(isNeeded);
  if (first.length === 0) return rows;
  // Moving one of these up or down would change nothing on the screen.
  const asked = first
    .flat()
    .map((row) => (row.type === "list-thread" ? { ...row, reorderSupported: false } : row));
  const others = blocks.filter((block) => !isNeeded(block)).flat();
  const count = first.flatMap(keysIn).filter((key) => needed.has(key)).length;
  // Unsent messages come with a title of their own.
  const between =
    others.length === 0 || others[0]?.type === "list-pending"
      ? []
      : [title(OTHERS, "Other threads", others.length)];
  return withLines([
    title(NEEDS_YOU, "Needs you", count),
    ...asked,
    ...between,
    ...others,
    ...rows.slice(end),
  ]);
}
