// "Plan ready" on top of the message box: Build is under the thumb however long the plan is.
import { type Bar, buildLabel, planBar } from "@t3tools/fork-core/plan";
import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  askForNote,
  type Builders,
  type Thread,
  useBuild,
  useBuilders,
  usePlanFacts,
} from "../adapters/plan";
import { Text } from "../kit/Card";
import { ComposerCard, PLAN_ICON } from "../kit/composer";
import { MenuIcon } from "../kit/MenuIcon";
import { buildMenu, pickedBuilder } from "./buildMenu";

type Choice = Builders["usual"];

const waitingWords = (count: number) =>
  count === 1 ? "Your waiting message goes first" : `Your ${count} waiting messages go first`;

function BuildButton(props: {
  readonly builders: Builders;
  readonly isDim: boolean;
  readonly onBuild: (choice: Choice, note: string) => void;
}) {
  const { builders, isDim, onBuild } = props;
  const { usual, elsewhere, choose } = builders;
  const label = buildLabel(usual);
  const onMenu = (id: string) => {
    const picked = pickedBuilder(id, builders);
    if (picked !== null) choose(picked);
    else if (id === "newThread") onBuild(elsewhere, "");
    else if (id === "note")
      void askForNote({
        title: "Note for the builder",
        message: "It goes below the plan.",
        initialValue: "",
        confirmText: label,
        onConfirm: (note) => onBuild(usual, note),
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
        onPress={() => onBuild(usual, "")}
        className="min-h-11 shrink justify-center py-2 pr-1 pl-4 active:opacity-70"
      >
        <Text
          className="text-sm font-t3-semibold text-prominent-action-foreground"
          numberOfLines={2}
        >
          {label}
        </Text>
      </Pressable>
      <MenuIcon label="Choose who builds and where" menu={buildMenu(builders)} onMenu={onMenu} />
    </View>
  );
}

function PlanBarView(props: {
  readonly bar: Bar;
  readonly builders: Builders;
  readonly mayAct: boolean;
  readonly onBuild: (choice: Choice, note: string) => Promise<void>;
}) {
  const { bar, builders, mayAct, onBuild } = props;
  const [building, setBuilding] = useState(false);
  const version = bar.plan.number > 1 ? `Version ${bar.plan.number}. ` : "";
  const detail = bar.kind === "waiting" ? waitingWords(bar.count) : `${version}Reply to change it`;
  const build = async (choice: Choice, note: string) => {
    setBuilding(true);
    await onBuild(choice, note);
    setBuilding(false);
  };
  return (
    <ComposerCard icon={PLAN_ICON}>
      <View className="min-h-11 min-w-28 flex-1 justify-center" accessible>
        <Text className="text-sm font-t3-semibold">Plan ready</Text>
        <Text className="text-xs text-foreground-muted">{detail}</Text>
      </View>
      {bar.kind === "waiting" ? null : (
        <BuildButton
          builders={builders}
          isDim={building || !mayAct}
          onBuild={(choice, note) => void build(choice, note)}
        />
      )}
    </ComposerCard>
  );
}

export function PlanBar({ thread }: { readonly thread: Thread }) {
  const facts = usePlanFacts(thread, null);
  const bar = planBar(facts);
  const builders = useBuilders(thread);
  const build = useBuild(thread);
  if (bar === null || builders === null) return null;
  return (
    <PlanBarView
      key={bar.plan.id}
      bar={bar}
      builders={builders}
      mayAct={facts.mayAct && facts.connected}
      onBuild={(choice, note) => build(bar.plan, choice, note)}
    />
  );
}
