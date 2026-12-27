// "Plan ready" on top of the message box: Build is under the thumb however long the plan is.
import { type Bar, planBar, readyWords } from "@t3tools/fork-core/plan";
import { buildLabel } from "@t3tools/fork-core/planBuild";
import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  askForNote,
  type Builders,
  type Thread,
  useBuilders,
  useBuildProgress,
  usePlanFacts,
  useSetPlan,
} from "../adapters/plan";
import { useBuild } from "../adapters/planCommands";
import { Button } from "../kit/Button";
import { Text } from "../kit/Card";
import { ComposerCard, PLAN_ICON } from "../kit/composer";
import { MenuIcon } from "../kit/MenuIcon";
import { buildMenu, pickedBuilder, pickedEffort } from "./buildMenu";
import { PlanReader } from "./PlanReader";

type ReadyBar = Extract<Bar, { kind: "ready" }>;

function BuildButton(props: {
  readonly builders: Builders;
  readonly label: string;
  readonly isDim: boolean;
  readonly onBuild: (note?: string) => void;
}) {
  const { builders, label, isDim, onBuild } = props;
  // What was written for a building that did not start.
  const [note, setNote] = useState("");
  const onMenu = (id: string) => {
    const picked = pickedBuilder(id, builders);
    const effort = pickedEffort(id);
    if (picked !== null) builders.choose(picked);
    else if (effort !== null) builders.chooseEffort(effort);
    else if (id === "note")
      void askForNote({
        title: "Note for the builder",
        message: "Anything to keep in mind, such as “only the first phase” or “use a crew”.",
        initialValue: note,
        confirmText: label,
        onConfirm: (written) => {
          setNote(written);
          onBuild(written);
        },
      });
  };
  return (
    <View
      className={`shrink flex-row items-center rounded-full bg-prominent-action ${isDim ? "opacity-45" : ""}`}
      pointerEvents={isDim ? "none" : "auto"}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isDim }}
        onPress={() => onBuild()}
        className="min-h-11 shrink justify-center py-2 pr-1 pl-4 active:opacity-70"
      >
        <Text
          className="text-sm font-t3-semibold text-prominent-action-foreground"
          numberOfLines={2}
        >
          {label}
        </Text>
      </Pressable>
      <MenuIcon label="Choose who builds" menu={buildMenu(builders)} onMenu={onMenu} />
    </View>
  );
}

function BarWords(props: {
  readonly title: string;
  readonly detail: string;
  readonly onPress: (() => void) | null;
}) {
  const { title, detail, onPress } = props;
  return (
    <Pressable
      accessibilityRole={onPress === null ? "text" : "button"}
      accessibilityLabel={`${title}. ${detail}`}
      accessibilityHint={onPress === null ? undefined : "Opens the plan"}
      disabled={onPress === null}
      onPress={onPress ?? undefined}
      className="min-h-11 min-w-28 flex-1 justify-center active:opacity-70"
    >
      <Text className="text-sm font-t3-semibold">{title}</Text>
      <Text className="text-xs text-foreground-muted">{detail}</Text>
    </Pressable>
  );
}

function ReadyPlan(props: {
  readonly bar: ReadyBar;
  readonly builders: Builders;
  readonly mayAct: boolean;
  readonly onBuild: (note: string) => Promise<boolean>;
}) {
  const { bar, builders, mayAct, onBuild } = props;
  const [isBuilding, setBuilding] = useState(false);
  const [isReading, setReading] = useState(false);
  const label = buildLabel(builders.usual, builders.planner);
  // Also for a page that was open when a message began to wait.
  const isDim = isBuilding || !mayAct || bar.waiting > 0;
  const build = async (note = "") => {
    setBuilding(true);
    const isStarted = await onBuild(note);
    setBuilding(false);
    if (isStarted) setReading(false);
  };
  return (
    <ComposerCard icon={PLAN_ICON}>
      <BarWords
        title="Plan ready"
        detail={readyWords(bar.waiting)}
        onPress={() => setReading(true)}
      />
      <BuildButton
        builders={builders}
        label={label}
        isDim={isDim}
        onBuild={(note) => void build(note)}
      />
      {isReading ? (
        <PlanReader
          plan={bar.plan}
          buildLabel={label}
          disabled={isDim}
          onClose={() => setReading(false)}
          onBuild={() => void build()}
        />
      ) : null}
    </ComposerCard>
  );
}

function ThreadBar({ thread }: { readonly thread: Thread }) {
  const facts = usePlanFacts(thread, null);
  const builders = useBuilders(thread);
  const progress = useBuildProgress(thread);
  const build = useBuild(thread);
  const setPlan = useSetPlan(thread, null);
  // Plan goes off before the turn starts. The bar waits for the turn, and is still there without one.
  const [held, setHeld] = useState<ReadyBar | null>(null);
  const bar = held ?? planBar(facts);
  if (bar === null)
    return progress === null ? null : (
      <ComposerCard icon={PLAN_ICON}>
        <BarWords title="Building the plan" detail={progress} onPress={null} />
      </ComposerCard>
    );
  if (bar.kind === "cannotPlan")
    return (
      <ComposerCard icon={PLAN_ICON}>
        <BarWords title="This agent cannot plan" detail="Choose another model" onPress={null} />
        <Button size="compact" label="Turn Plan off" onPress={() => void setPlan("default")} />
      </ComposerCard>
    );
  if (builders === null) return null;
  const buildHere = async (note: string) => {
    setHeld(bar);
    const isStarted = await build(bar.plan, builders, note);
    setHeld(null);
    return isStarted;
  };
  return (
    <ReadyPlan
      // Another plan starts with an empty note.
      key={bar.plan.id}
      bar={bar}
      builders={builders}
      mayAct={facts.mayAct && facts.connected}
      onBuild={buildHere}
    />
  );
}

/** Each thread has its own. */
export const PlanBar = ({ thread }: { readonly thread: Thread }) => (
  <ThreadBar key={`${thread.environmentId} ${thread.id}`} thread={thread} />
);
