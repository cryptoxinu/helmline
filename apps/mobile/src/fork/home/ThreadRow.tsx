import { View } from "react-native";

import {
  useAgentStates,
  useAskInWords,
  type HomeProps,
  type RowRights,
  type Thread,
} from "../adapters/threads";
import { Pill, Text } from "../kit/Card";
import { useHasLargeText } from "../kit/largeText";
import { AgentStrip } from "../kit/Marks";
import { RowActions, type RowMenu } from "../kit/RowActions";
import type { HomeRow } from "@t3tools/fork-core/threads";

const LATER = "later:";

function menuFor(thread: Thread, rights: RowRights): RowMenu {
  if (!rights.mayAct) return [];
  const settled = thread.settledOverride === "settled";
  return [
    settled
      ? { id: "undone", title: "Move Back", image: "arrow.uturn.backward" }
      : { id: "done", title: "Mark Done", image: "checkmark" },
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

function runMenu(id: string, thread: Thread, home: HomeProps): void {
  if (id === "done") void home.onSettleThread(thread);
  else if (id === "undone") home.onUnsettleThread(thread);
  else if (id === "build") home.onNewThreadOnBranch(thread);
  else if (id === "rename") home.onRenameThread(thread);
  else if (id === "delete") home.onDeleteThread(thread);
  else if (id.startsWith(LATER)) void home.onSnoozeThread(thread, id.slice(LATER.length));
}

const DETAIL_COLOURS = {
  needsYou: "text-warning-foreground",
  failed: "text-danger-foreground",
  working: "text-foreground-muted",
  waiting: "text-foreground-muted",
  done: "text-foreground-muted",
} as const;

export function ThreadRow(props: {
  readonly row: HomeRow;
  readonly thread: Thread;
  readonly rights: RowRights;
  readonly home: HomeProps;
}) {
  const { row, thread, rights, home } = props;
  const agents = useAgentStates(thread);
  const detail = useAskInWords(thread, row.ask) ?? row.detail;
  const isLarge = useHasLargeText();
  const lines = isLarge ? 3 : 1;
  const place = [row.project, row.action === null ? null : row.time].filter(Boolean).join(" · ");
  return (
    <RowActions
      rowKey={row.key}
      title={row.title}
      label={[row.title, detail, row.project, row.time].filter(Boolean).join(", ")}
      menu={menuFor(thread, rights)}
      onMenu={(id) => runMenu(id, thread, home)}
      onOpen={() => home.onSelectThread(thread)}
      onDone={
        rights.mayAct && row.bucket !== "working" && thread.settledOverride !== "settled"
          ? () => void home.onSettleThread(thread)
          : null
      }
    >
      <View className={isLarge ? "items-start gap-3" : "flex-row items-center gap-3"}>
        <View className={isLarge ? "w-full" : "flex-1"}>
          <View className="flex-row items-baseline gap-2">
            <Text className="flex-1 text-base font-t3-semibold" numberOfLines={lines}>
              {row.title}
            </Text>
            {row.action === null ? (
              <Text className="text-xs text-foreground-muted">{row.time}</Text>
            ) : null}
          </View>
          {detail === null ? null : (
            <Text
              className={`text-sm ${DETAIL_COLOURS[row.bucket]}`}
              numberOfLines={row.ask === null ? lines : lines + 1}
            >
              {detail}
            </Text>
          )}
          {row.bucket === "done" || !row.reachable ? null : <AgentStrip agents={agents} />}
          {place === "" ? null : (
            <Text className="mt-0.5 text-xs text-foreground-muted" numberOfLines={1}>
              {place}
            </Text>
          )}
        </View>
        {row.action === null ? null : <Pill label={row.action} />}
      </View>
    </RowActions>
  );
}
