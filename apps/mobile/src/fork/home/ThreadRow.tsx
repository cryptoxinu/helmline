import { memo } from "react";
import { View } from "react-native";

import {
  useAgentStates,
  useAskInWords,
  type RowRights,
  type RowTargets,
  type Thread,
} from "../adapters/threads";
import { Pill, Text } from "../kit/Card";
import { useHasLargeText } from "../kit/largeText";
import { AgentStrip } from "../kit/Marks";
import { RowActions } from "../kit/RowActions";
import { sameFields, type HomeRow } from "@t3tools/fork-core/threads";
import { menuFor, runMenu } from "./rowMenu";

const DETAIL_COLOURS = {
  needsYou: "text-warning-foreground",
  failed: "text-danger-foreground",
  working: "text-foreground-muted",
  waiting: "text-foreground-muted",
  done: "text-foreground-muted",
} as const;

interface RowProps {
  readonly row: HomeRow;
  readonly thread: Thread;
  readonly rights: RowRights;
  readonly targets: RowTargets;
}

/** Every step of every agent redraws Home; a row whose own thread did not change stays as it is. */
export const ThreadRow = memo(
  Row,
  (before, after) =>
    before.thread === after.thread &&
    sameFields(before.row, after.row) &&
    sameFields(before.rights, after.rights) &&
    sameFields(before.targets, after.targets),
);

function Row(props: RowProps) {
  const { row, thread, rights, targets } = props;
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
      menu={menuFor(row, thread, rights)}
      onMenu={(id) => runMenu(id, thread, targets)}
      onOpen={() => targets.onSelectThread(thread)}
      onDone={
        rights.mayAct && row.bucket !== "working" && thread.settledOverride !== "settled"
          ? () => void targets.onSettleThread(thread)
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
