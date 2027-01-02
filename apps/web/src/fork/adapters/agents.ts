// The agents a thread has at work, wherever their rows are in the chat.
import { useAtomValue } from "@effect/atom-react";
import {
  countLiveSubagentTurnItems,
  isLiveSubagentTurnItem,
} from "@t3tools/client-runtime/state/subagentRuntime";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";

import { environmentThreadDetails } from "../../state/threads";

export type { ScopedThreadRef };
export type AgentItem = Extract<OrchestrationV2TurnItem, { type: "subagent" }>;

type Items = ReadonlyArray<OrchestrationV2TurnItem>;
const NONE: Items = [];

export function useAgentCount(threadRef: ScopedThreadRef): number {
  return useAtomValue(environmentThreadDetails.threadAtom(threadRef), (thread) =>
    countLiveSubagentTurnItems(thread?.projection.turnItems ?? NONE),
  );
}

/** Several messages waiting for one agent on a linked Mac are one agent, as in the count. */
export function agentsAtWork(items: Items): ReadonlyArray<AgentItem> {
  const seen = new Set<string>();
  return items.filter((item): item is AgentItem => {
    if (item.type !== "subagent" || !isLiveSubagentTurnItem(item)) return false;
    const { remoteChild } = item;
    if (remoteChild === undefined) return true;
    const key = `${remoteChild.environmentId}:${remoteChild.threadId}`;
    return !seen.has(key) && seen.add(key) !== undefined;
  });
}

export function useAgentsAtWork(threadRef: ScopedThreadRef): ReadonlyArray<AgentItem> {
  const items = useAtomValue(
    environmentThreadDetails.threadAtom(threadRef),
    (thread) => thread?.projection.turnItems ?? NONE,
  );
  return agentsAtWork(items);
}
