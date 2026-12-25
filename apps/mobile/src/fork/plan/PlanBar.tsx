// "Plan ready" on top of the message box: Build is under the thumb however long the plan is.
import {
  type Bar,
  buildLabel,
  type BuildExtras,
  NO_EXTRAS,
  planBar,
  type PlanVersion,
} from "@t3tools/fork-core/plan";
import { planSteps } from "@t3tools/fork-core/planSteps";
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
import { BuildSteps } from "./BuildSteps";
import { PlanReader } from "./PlanReader";

type Choice = Builders["usual"];
type OnBuild = (choice: Choice, extras?: Partial<BuildExtras>) => void;

const waitingWords = (count: number) =>
  count === 1 ? "Your waiting message goes first" : `Your ${count} waiting messages go first`;

function BuildButton(props: {
  readonly builders: Builders;
  readonly hasSteps: boolean;
  readonly isDim: boolean;
  readonly onBuild: OnBuild;
  readonly onSteps: () => void;
}) {
  const { builders, hasSteps, isDim, onBuild, onSteps } = props;
  const { usual, elsewhere, choose } = builders;
  const label = buildLabel(usual);
  const onMenu = (id: string) => {
    const picked = pickedBuilder(id, builders);
    if (picked !== null) choose(picked);
    else if (id === "newThread") onBuild(elsewhere);
    else if (id === "steps") onSteps();
    else if (id === "note")
      void askForNote({
        title: "Note for the builder",
        message: "It goes below the plan.",
        initialValue: "",
        confirmText: label,
        onConfirm: (note) => onBuild(usual, { note }),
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
        onPress={() => onBuild(usual)}
        className="min-h-11 shrink justify-center py-2 pr-1 pl-4 active:opacity-70"
      >
        <Text
          className="text-sm font-t3-semibold text-prominent-action-foreground"
          numberOfLines={2}
        >
          {label}
        </Text>
      </Pressable>
      <MenuIcon
        label="Choose who builds and where"
        menu={buildMenu(builders, hasSteps)}
        onMenu={onMenu}
      />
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

function BuildingBar({ bar }: { readonly bar: Extract<Bar, { kind: "building" }> }) {
  const { number, progress } = bar;
  const title = number !== null && number > 1 ? `Building version ${number}` : "Building the plan";
  const detail = progress === null ? "At work" : `${progress.done} of ${progress.total} steps done`;
  return (
    <ComposerCard icon={PLAN_ICON}>
      <BarWords title={title} detail={detail} onPress={null} />
    </ComposerCard>
  );
}

function PlanBarView(props: {
  readonly bar: Exclude<Bar, { kind: "building" }>;
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly builders: Builders;
  readonly mayAct: boolean;
  readonly onBuild: ReturnType<typeof useBuild>;
}) {
  const { bar, versions, builders, mayAct, onBuild } = props;
  const [building, setBuilding] = useState(false);
  const [open, setOpen] = useState<"plan" | "steps" | null>(null);
  const steps = planSteps(bar.plan.markdown);
  const version = bar.plan.number > 1 ? `Version ${bar.plan.number}. ` : "";
  const detail = bar.kind === "waiting" ? waitingWords(bar.count) : `${version}Reply to change it`;
  const close = () => setOpen(null);
  const build = async (choice: Choice, extras: Partial<BuildExtras> = {}) => {
    close();
    setBuilding(true);
    await onBuild(bar.plan, choice, { ...NO_EXTRAS, ...extras });
    setBuilding(false);
  };
  return (
    <ComposerCard icon={PLAN_ICON}>
      <BarWords title="Plan ready" detail={detail} onPress={() => setOpen("plan")} />
      {bar.kind === "waiting" ? null : (
        <BuildButton
          builders={builders}
          hasSteps={steps.length > 0}
          isDim={building || !mayAct}
          onBuild={(choice, extras) => void build(choice, extras)}
          onSteps={() => setOpen("steps")}
        />
      )}
      {open === "plan" ? (
        <PlanReader
          versions={versions}
          startAt={bar.plan}
          startWithChanges={false}
          builders={mayAct && bar.kind === "ready" ? builders : null}
          onBuild={onBuild}
          onClose={close}
        />
      ) : null}
      {open === "steps" ? (
        <BuildSteps
          steps={steps}
          onClose={close}
          onBuild={(picked) => void build(builders.usual, { steps: picked })}
        />
      ) : null}
    </ComposerCard>
  );
}

export function PlanBar({ thread }: { readonly thread: Thread }) {
  const facts = usePlanFacts(thread, null);
  const bar = planBar(facts);
  const builders = useBuilders(thread);
  const build = useBuild(thread);
  if (bar?.kind === "building") return <BuildingBar bar={bar} />;
  if (bar === null || builders === null) return null;
  return (
    <PlanBarView
      key={bar.plan.id}
      bar={bar}
      versions={facts.versions}
      builders={builders}
      mayAct={facts.mayAct && facts.connected}
      onBuild={build}
    />
  );
}
