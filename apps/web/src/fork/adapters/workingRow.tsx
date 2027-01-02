// T3's line "Working for", and its row for one agent.
import { type ComponentProps, use } from "react";

import { WorkingTimelineRow } from "../../components/chat/TimelineWorkGroupRows";
import { TimelineRowCtx } from "../../components/chat/timelineRowContext";
import { SubagentTurnItemLink } from "../../components/chat/V2LifecycleRow";
import type { AgentItem, ScopedThreadRef } from "./agents";

export type WorkingRowProps = ComponentProps<typeof WorkingTimelineRow>;

export const useTimelineThread = (): ScopedThreadRef | null => use(TimelineRowCtx).threadRef;

/** `quiet` leaves the number of agents out. */
export function WorkingLine({ row, quiet }: WorkingRowProps & { readonly quiet: boolean }) {
  const shown = quiet && row.agents ? { ...row, agents: { ...row.agents, running: 0 } } : row;
  return <WorkingTimelineRow row={shown} />;
}

/** One agent: its name, what it does now, its state and time. A click opens it. */
export function AgentRow(props: { readonly threadRef: ScopedThreadRef; readonly item: AgentItem }) {
  const { threadRef, item } = props;
  const { onOpenThread } = use(TimelineRowCtx);
  const { childThreadId } = item;
  return (
    <SubagentTurnItemLink
      parentRef={threadRef}
      item={item}
      onOpenThread={onOpenThread}
      background={{ action: null, fallbackTitle: "Subagent", childThreadId }}
    />
  );
}
