import { Fragment, type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";

import { useKeepMacsInformed } from "../adapters/notifications";
import { useHomeScope } from "../adapters/scope";
import { factsOf, threadKey, useHomeClock, type HomeProps, type Thread } from "../adapters/threads";
import { Card, CardLine, FoldTitle, Text } from "../kit/Card";
import { ListScreen } from "../kit/ListScreen";
import { useHasLargeText } from "../kit/largeText";
import { BucketMark } from "../kit/Marks";
import { ThreadList } from "../kit/ThreadList";
import { groupThreads, headline, type Bucket } from "@t3tools/fork-core/threads";
import { ScopeMenu } from "./ScopeMenu";
import { ThreadRow } from "./ThreadRow";

const BUCKET_TITLES: Readonly<Record<Bucket, string>> = {
  needsYou: "Needs you",
  failed: "Failed",
  working: "Working",
  waiting: "Waiting",
  done: "Done",
};

/** Buckets that start as one line, because nothing in them is waiting for the person. */
const FOLDED: ReadonlySet<Bucket> = new Set(["done"]);

/** Whether upstream's own list serves better: searching, choosing several, or nothing to show. */
function usesFullList(home: HomeProps): boolean {
  return (
    home.searchActive === true ||
    home.searchQuery.trim() !== "" ||
    home.selection.active ||
    (home.threads.length === 0 && home.pendingTasks.length === 0)
  );
}

/** @param notice what another feature has to say here, above the threads */
export function HomeScreen(props: { readonly home: HomeProps; readonly notice: ReactNode }) {
  const { home, notice } = props;
  useKeepMacsInformed();
  return usesFullList(home) ? <ThreadList {...home} /> : <Buckets home={home} notice={notice} />;
}

function UnsentTasks(props: { readonly home: HomeProps }) {
  const { pendingTasks, onSelectPendingTask } = props.home;
  if (pendingTasks.length === 0) return null;
  return (
    <>
      <FoldTitle
        mark={<BucketMark bucket="waiting" />}
        title="Not sent yet"
        count={pendingTasks.length}
        open
        onPress={null}
      />
      <Card>
        {pendingTasks.map((task, index) => (
          <Fragment key={task.key}>
            {index === 0 ? null : <CardLine />}
            <Pressable
              accessibilityRole="button"
              className="px-4 py-3 active:bg-row-hover"
              onPress={() => onSelectPendingTask(task)}
            >
              <Text className="text-base font-t3-semibold" numberOfLines={1}>
                {task.title}
              </Text>
              <Text className="text-sm text-foreground-muted">
                {task.kind === "draft" ? "Draft" : "Sends when your Mac is reachable"}
              </Text>
            </Pressable>
          </Fragment>
        ))}
      </Card>
    </>
  );
}

function Buckets(props: { readonly home: HomeProps; readonly notice: ReactNode }) {
  const { home, notice } = props;
  const [toggled, setToggled] = useState<ReadonlySet<Bucket>>(new Set());
  const { now, rightsOn } = useHomeClock(home.threads);
  const scope = useHomeScope(home);
  const isLarge = useHasLargeText();
  const threads = new Map<string, Thread>(
    scope.threads.map((thread) => [threadKey(thread), thread]),
  );
  const groups = groupThreads(
    scope.threads.map((thread) => factsOf(thread, scope.projectTitle(thread), now)),
    Date.parse(now),
  );
  const top = headline(
    Object.fromEntries(groups.map((group) => [group.bucket, group.rows.length])),
  );
  const toggle = (bucket: Bucket) => {
    const next = new Set(toggled);
    if (!next.delete(bucket)) next.add(bucket);
    setToggled(next);
  };
  return (
    <ListScreen>
      <View className={`${isLarge ? "items-start" : "flex-row items-start"} gap-3 px-1 pb-1 pt-2`}>
        <View className={isLarge ? "" : "flex-1"} accessible accessibilityRole="header">
          <Text className="text-3xl font-t3-bold">{top.title}</Text>
          <Text className="text-sm text-foreground-muted">{top.rest}</Text>
        </View>
        <ScopeMenu scope={scope} home={home} />
      </View>
      {notice}
      <UnsentTasks home={home} />
      {groups.map(({ bucket, rows }) => {
        const open = FOLDED.has(bucket) === toggled.has(bucket);
        return (
          <Fragment key={bucket}>
            <FoldTitle
              mark={<BucketMark bucket={bucket} />}
              title={BUCKET_TITLES[bucket]}
              count={rows.length}
              open={open}
              onPress={bucket === "needsYou" ? null : () => toggle(bucket)}
            />
            {open ? (
              <Card>
                {rows.map((row, index) => {
                  const thread = threads.get(row.key);
                  if (thread === undefined) return null;
                  return (
                    <Fragment key={row.key}>
                      {index === 0 ? null : <CardLine />}
                      <ThreadRow
                        row={row}
                        thread={thread}
                        rights={rightsOn(thread.environmentId)}
                        home={home}
                      />
                    </Fragment>
                  );
                })}
              </Card>
            ) : null}
          </Fragment>
        );
      })}
    </ListScreen>
  );
}
