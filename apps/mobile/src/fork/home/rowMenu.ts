// What a long press on a thread offers.
import type { HomeRow } from "@t3tools/fork-core/threads";
import type { RowRights, RowTargets, Thread } from "../adapters/threads";
import type { RowMenu } from "../kit/RowActions";

const LATER = "later:";

export function menuFor(row: HomeRow, thread: Thread, rights: RowRights): RowMenu {
  if (!rights.mayAct) return [];
  const settled = thread.settledOverride === "settled";
  return [
    settled
      ? { id: "undone", title: "Move Back", image: "arrow.uturn.backward" }
      : { id: "done", title: "Mark Done", image: "checkmark" },
    ...(row.isPutOff
      ? [{ id: "now", title: "Bring Back Now", image: "arrow.uturn.backward" }]
      : []),
    ...(rights.laterTimes.length > 0 && !settled
      ? [
          {
            id: "later",
            title: "Later",
            image: "clock",
            subactions: rights.laterTimes.map((preset) => ({
              id: `${LATER}${preset.snoozedUntil}`,
              title: preset.label,
              subtitle: preset.whenLabel,
            })),
          },
        ]
      : []),
    { id: "build", title: "Build On This", image: "arrow.triangle.branch" },
    { id: "rename", title: "Rename", image: "pencil" },
    { id: "delete", title: "Delete", image: "trash", attributes: { destructive: true } },
  ];
}

export function runMenu(id: string, thread: Thread, targets: RowTargets): void {
  if (id === "done") void targets.onSettleThread(thread);
  else if (id === "undone") targets.onUnsettleThread(thread);
  else if (id === "now") void targets.onUnsnoozeThread(thread);
  else if (id === "build") targets.onNewThreadOnBranch(thread);
  else if (id === "rename") targets.onRenameThread(thread);
  else if (id === "delete") targets.onDeleteThread(thread);
  else if (id.startsWith(LATER)) void targets.onSnoozeThread(thread, id.slice(LATER.length));
}
