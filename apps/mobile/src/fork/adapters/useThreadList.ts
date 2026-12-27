import { factsOf, threadKey } from "@t3tools/fork-core/adapters/threads";
import { bucketOf } from "@t3tools/fork-core/threads";
import { useMemo } from "react";

import { useThreadList as useUpstreamList } from "../../features/threads/useThreadList";
import { needsYouFirst } from "./needsYouFirst";

type Input = Parameters<typeof useUpstreamList>[0];

/** T3's list for Home, with what needs the person on top. A search lists its matches as T3 does. */
export function useThreadList(input: Input): ReturnType<typeof useUpstreamList> {
  const list = useUpstreamList(input);
  const { threads, now } = input;
  const isSearching = input.searchQuery.trim() !== "";
  const items = useMemo(() => {
    if (isSearching) return list.items;
    const needed = threads.filter((thread) => bucketOf(factsOf(thread, null, now)) === "needsYou");
    return needsYouFirst(list.items, new Set(needed.map(threadKey)));
  }, [list.items, threads, now, isSearching]);
  return { ...list, items };
}
