// "Plan ready" on top of the message box: Build is under the thumb however long the plan is.
import { type Bar, planBar, readyWords } from "@t3tools/fork-core/plan";
import { buildLabel } from "@t3tools/fork-core/planBuild";
import { useEffect, useRef, useState } from "react";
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
import { say } from "../kit/say";
import { buildMenu, type Offer, pickedBuilder, pickedEffort, stillOffered } from "./buildMenu";
import { PlanReader } from "./PlanReader";

type ReadyBar = Extract<Bar, { kind: "ready" }>;

interface BuildButtonProps extends Offer {
  readonly builders: Builders;
  /** Nobody can build now, whoever is chosen. */
  readonly isDim: boolean;
  readonly onBuild: (note?: string) => void;
}

function BuildButton(props: BuildButtonProps) {
  const { builders, label, canBuild, isDim, onBuild } = props;
  // What was written for a building that did not start.
  const [note, setNote] = useState("");
  const latest = useRef<BuildButtonProps>(props);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the phone's own prompt stays open across renders and answers later.
  useEffect(() => {
    latest.current = props;
  });
  const onMenu = (id: string) => {
    const picked = pickedBuilder(id, builders);
    const effort = pickedEffort(id);
    if (picked !== null) builders.choose(picked);
    else if (effort !== null) builders.chooseEffort(effort);
    else if (id === "note")
      void askForNote({
        title: "Note for the builder",
        message: "Anything to keep in mind, such as “use a crew”.",
        initialValue: note,
        confirmText: label,
        onConfirm: (written) => {
          setNote(written);
          if (stillOffered(label, latest.current)) latest.current.onBuild(written);
          else
            say(
              "The plan is not being built",
              "Something changed while you wrote. Your note is kept.",
            );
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
        accessibilityState={{ disabled: !canBuild }}
        disabled={!canBuild}
        onPress={() => onBuild()}
        className={`min-h-11 shrink justify-center py-2 pr-1 pl-4 active:opacity-70 ${canBuild || isDim ? "" : "opacity-45"}`}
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

/** Only a plan that is ready looks through the models. */
function ReadyPlan(props: {
  readonly thread: Thread;
  readonly bar: ReadyBar;
  readonly mayAct: boolean;
}) {
  const { thread, bar, mayAct } = props;
  const builders = useBuilders(thread);
  const startBuild = useBuild(thread);
  const [isBuilding, setBuilding] = useState(false);
  const [isReading, setReading] = useState(false);
  if (builders === null) return null;
  const label = buildLabel(builders.usual, builders.planner);
  // Also for a page that was open when a message began to wait.
  const isDim = isBuilding || !mayAct || bar.waiting > 0;
  const canBuild = !isDim && builders.usual.ready;
  const build = async (note = "") => {
    setBuilding(true);
    const isStarted = await startBuild(bar.plan, builders, note);
    setBuilding(false);
    if (isStarted) setReading(false);
  };
  return (
    <ComposerCard icon={PLAN_ICON}>
      <BarWords
        title="Plan ready"
        detail={readyWords(bar.waiting, builders.usual.ready)}
        onPress={() => setReading(true)}
      />
      <BuildButton
        builders={builders}
        label={label}
        canBuild={canBuild}
        isDim={isDim}
        onBuild={(note) => void build(note)}
      />
      {isReading ? (
        <PlanReader
          plan={bar.plan}
          buildLabel={label}
          disabled={!canBuild}
          onClose={() => setReading(false)}
          onBuild={() => void build()}
        />
      ) : null}
    </ComposerCard>
  );
}

function ThreadBar({ thread }: { readonly thread: Thread }) {
  const facts = usePlanFacts(thread, null);
  const progress = useBuildProgress(thread);
  const setPlan = useSetPlan(thread, null);
  const bar = planBar(facts);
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
  return (
    <ReadyPlan
      // Another plan starts with an empty note.
      key={bar.plan.id}
      thread={thread}
      bar={bar}
      mayAct={facts.mayAct && facts.connected}
    />
  );
}

/** Each thread has its own. */
export const PlanBar = ({ thread }: { readonly thread: Thread }) => (
  <ThreadBar key={`${thread.environmentId} ${thread.id}`} thread={thread} />
);
