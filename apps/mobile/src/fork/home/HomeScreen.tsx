import { Fragment, type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";

import { useHomeScope } from "../adapters/scope";
import {
  factsOf,
  threadKey,
  useHomeClock,
  type HomeProps,
  type RowTargets,
  type Thread,
} from "../adapters/threads";
import { Card, CardLine, FoldTitle, Text } from "../kit/Card";
import { ListScreen } from "../kit/ListScreen";
import { useHasLargeText } from "../kit/largeText";
import { BucketMark } from "../kit/Marks";
import { RowActions } from "../kit/RowActions";
import { ThreadList } from "../kit/ThreadList";
import { groupThreads, headline, type Bucket, type HomeRow } from "@t3tools/fork-core/threads";
import { Outside } from "./Outside";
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

/** Rows a section starts with. This page draws every row it has, so a long history waits for a tap. */
const FIRST_ROWS = 20;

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
  return (
    <>
      <Outside />
      {usesFullList(home) ? <ThreadList {...home} /> : <Buckets home={home} notice={notice} />}
    </>
  );
}

function UnsentTasks(props: {
  readonly home: HomeProps;
  readonly tasks: HomeProps["pendingTasks"];
}) {
  const { home, tasks } = props;
  if (tasks.length === 0) return null;
  return (
    <>
      <FoldTitle
        mark={<BucketMark bucket="waiting" />}
        title="Not sent yet"
        count={tasks.length}
        open
        onPress={null}
      />
      <Card>
        {tasks.map((task, index) => {
          const state = task.kind === "draft" ? "Draft" : "Sends when your Mac is reachable";
          return (
            <Fragment key={task.key}>
              {index === 0 ? null : <CardLine />}
              <RowActions
                rowKey={task.key}
                title={task.title}
                label={`${task.title}, ${state}`}
                menu={[
                  {
                    id: "delete",
                    title: "Delete",
                    image: "trash",
                    attributes: { destructive: true },
                  },
                ]}
                onMenu={() => home.onDeletePendingTask(task)}
                onOpen={() => home.onSelectPendingTask(task)}
                onDone={null}
              >
                <Text className="text-base font-t3-semibold" numberOfLines={1}>
                  {task.title}
                </Text>
                <Text className="text-sm text-foreground-muted">{state}</Text>
              </RowActions>
            </Fragment>
          );
        })}
      </Card>
    </>
  );
}

interface Group {
  readonly bucket: Bucket;
  readonly rows: ReadonlyArray<HomeRow>;
}

function ShowAll(props: { readonly count: number; readonly onPress: () => void }) {
  return (
    <>
      <CardLine />
      <Pressable
        accessibilityRole="button"
        className="min-h-11 justify-center px-4 active:bg-row-hover"
        onPress={props.onPress}
      >
        <Text className="text-base font-t3-medium">{`Show all ${props.count}`}</Text>
      </Pressable>
    </>
  );
}

function BucketSection(props: {
  readonly group: Group;
  readonly open: boolean;
  readonly onFold: () => void;
  readonly children: (row: HomeRow) => ReactNode;
}) {
  const { bucket, rows } = props.group;
  const [showsAll, setShowsAll] = useState(false);
  const isCut = !showsAll && bucket !== "needsYou" && rows.length > FIRST_ROWS;
  return (
    <>
      <FoldTitle
        mark={<BucketMark bucket={bucket} />}
        title={BUCKET_TITLES[bucket]}
        count={rows.length}
        open={props.open}
        onPress={bucket === "needsYou" ? null : props.onFold}
      />
      {props.open ? (
        <Card>
          {(isCut ? rows.slice(0, FIRST_ROWS) : rows).map((row, index) => (
            <Fragment key={row.key}>
              {index === 0 ? null : <CardLine />}
              {props.children(row)}
            </Fragment>
          ))}
          {isCut ? <ShowAll count={rows.length} onPress={() => setShowsAll(true)} /> : null}
        </Card>
      ) : null}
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
  const targets: RowTargets = {
    onSelectThread: home.onSelectThread,
    onSettleThread: home.onSettleThread,
    onUnsettleThread: home.onUnsettleThread,
    onNewThreadOnBranch: home.onNewThreadOnBranch,
    onRenameThread: home.onRenameThread,
    onDeleteThread: home.onDeleteThread,
    onSnoozeThread: home.onSnoozeThread,
    onUnsnoozeThread: home.onUnsnoozeThread,
  };
  const toggle = (bucket: Bucket) => {
    const next = new Set(toggled);
    if (!next.delete(bucket)) next.add(bucket);
    setToggled(next);
  };
  const section = (group: Group) => (
    <BucketSection
      key={group.bucket}
      group={group}
      open={FOLDED.has(group.bucket) === toggled.has(group.bucket)}
      onFold={() => toggle(group.bucket)}
    >
      {(row) => {
        const thread = threads.get(row.key);
        if (thread === undefined) return null;
        const rights = rightsOn(thread.environmentId);
        return <ThreadRow row={row} thread={thread} rights={rights} targets={targets} />;
      }}
    </BucketSection>
  );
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
      {groups.filter(({ bucket }) => bucket === "needsYou").map(section)}
      <UnsentTasks home={home} tasks={scope.unsent} />
      {groups.filter(({ bucket }) => bucket !== "needsYou").map(section)}
    </ListScreen>
  );
}
