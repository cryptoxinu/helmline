// "Plan ready" on top of the message box: Build is under the thumb however long the plan is.
import {
  type Bar,
  planBar,
  type PlanFacts,
  type PlanVersion,
  progressWords,
  readyWords,
} from "@t3tools/fork-core/plan";
import {
  type BuildExtras,
  buildLabel,
  NO_EXTRAS,
  type Part,
  partOf,
  restOf,
} from "@t3tools/fork-core/planBuild";
import { planSteps } from "@t3tools/fork-core/planSteps";
import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  askForNote,
  type Builders,
  type Thread,
  useBuilders,
  usePlanFacts,
  useSetPlan,
} from "../adapters/plan";
import { type Planning, usePlanning } from "../adapters/planCommands";
import { Button } from "../kit/Button";
import { Text } from "../kit/Card";
import { ComposerCard, PLAN_ICON } from "../kit/composer";
import { MenuIcon } from "../kit/MenuIcon";
import { buildMenu, pickedBuilder, pickedEffort } from "./buildMenu";
import { BuildSteps } from "./BuildSteps";
import { PlanReader } from "./PlanReader";

type Choice = Builders["usual"];
type OpenBar = Extract<Bar, { kind: "ready" | "waiting" }>;
type OnBuild = (choice: Choice, extras?: Partial<BuildExtras>) => void;

const waitingWords = (count: number) =>
  count === 1 ? "Your waiting message goes first" : `Your ${count} waiting messages go first`;

function detailOf(bar: OpenBar): string {
  if (bar.kind === "waiting") return waitingWords(bar.count);
  const version = bar.plan.number > 1 ? `Version ${bar.plan.number}. ` : "";
  return `${version}${readyWords(bar)}`;
}

function BuildButton(props: {
  readonly builders: Builders;
  readonly rest: Part | null;
  /** What was written for a building that did not start. */
  readonly note: string;
  readonly onNote: (note: string) => void;
  readonly hasSteps: boolean;
  readonly isDim: boolean;
  readonly onBuild: OnBuild;
  readonly onSteps: () => void;
}) {
  const { builders, rest, note, onNote, hasSteps, isDim, onBuild, onSteps } = props;
  const { usual, elsewhere, choose, chooseEffort } = builders;
  const label = buildLabel(usual, rest);
  const onMenu = (id: string) => {
    const picked = pickedBuilder(id, builders);
    const effort = pickedEffort(id);
    if (picked !== null) choose(picked);
    else if (effort !== null) chooseEffort(effort);
    else if (id === "orchestrate" || id === "direct")
      onBuild(usual, { orchestrate: id === "orchestrate" });
    else if (id === "newThread") onBuild(elsewhere);
    else if (id === "steps") onSteps();
    else if (id === "note")
      void askForNote({
        title: "Note for the builder",
        message: "It goes below the plan.",
        initialValue: note,
        confirmText: label,
        onConfirm: (written) => {
          onNote(written);
          onBuild(usual, { note: written });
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

function BuildingBar(props: {
  readonly bar: Extract<Bar, { kind: "building" }>;
  /** Null for a plan of another thread. */
  readonly onRead: (() => void) | null;
}) {
  const { number, progress } = props.bar;
  const verb = props.bar.orchestrated ? "Orchestrating" : "Building";
  const title = number !== null && number > 1 ? `${verb} version ${number}` : `${verb} the plan`;
  return (
    <ComposerCard icon={PLAN_ICON}>
      <BarWords
        title={title}
        detail={progressWords(progress) ?? "At work"}
        onPress={props.onRead}
      />
    </ComposerCard>
  );
}

function CannotPlanBar({ onOff }: { readonly onOff: () => void }) {
  return (
    <ComposerCard icon={PLAN_ICON}>
      <BarWords title="This agent cannot plan" detail="Choose another model" onPress={null} />
      <Button size="compact" label="Turn Plan off" onPress={onOff} />
    </ComposerCard>
  );
}

function PlanBarView(props: {
  readonly bar: OpenBar;
  readonly builders: Builders;
  readonly mayAct: boolean;
  readonly onRead: () => void;
  readonly onBuild: Planning["build"];
}) {
  const { bar, builders, mayAct, onRead, onBuild } = props;
  const [building, setBuilding] = useState(false);
  const [isPicking, setPicking] = useState(false);
  const [note, setNote] = useState("");
  const rest = restOf(bar.kind === "ready" ? bar.parts : null);
  const left = rest ?? { steps: planSteps(bar.plan.markdown), done: [], isLast: true };
  // Also for a list that was open when a message began to wait.
  const isDim = building || !mayAct || bar.kind === "waiting";
  const build = async (choice: Choice, extras: Partial<BuildExtras> = {}) => {
    setBuilding(true);
    const isBuilding = await onBuild(bar.plan, choice, { ...NO_EXTRAS, part: rest, ...extras });
    setBuilding(false);
    // What was picked is still there when nothing started.
    if (isBuilding) setPicking(false);
  };
  return (
    <ComposerCard icon={PLAN_ICON}>
      <BarWords title="Plan ready" detail={detailOf(bar)} onPress={onRead} />
      {bar.kind === "waiting" ? null : (
        <BuildButton
          builders={builders}
          rest={rest}
          note={note}
          onNote={setNote}
          hasSteps={left.steps.length > 1}
          isDim={isDim}
          onBuild={(choice, extras) => void build(choice, extras)}
          onSteps={() => setPicking(true)}
        />
      )}
      {isPicking ? (
        <BuildSteps
          steps={left.steps}
          disabled={isDim}
          onClose={() => setPicking(false)}
          onBuild={(picked) => void build(builders.usual, { part: partOf(picked, left) })}
        />
      ) : null}
    </ComposerCard>
  );
}

/** The plan whose turn it is, open to read. */
function Reader(props: {
  readonly facts: PlanFacts;
  readonly plan: PlanVersion;
  readonly builders: Builders | null;
  readonly planning: Planning;
  readonly onClose: () => void;
}) {
  const { facts, plan, builders, planning, onClose } = props;
  const isFree = facts.mayAct && facts.connected && !facts.working && facts.waiting === 0;
  return (
    <PlanReader
      versions={facts.versions}
      work={facts.work}
      startAt={plan}
      startWithChanges={false}
      builders={isFree ? builders : null}
      onBuild={planning.build}
      onChange={planning.change}
      onClose={onClose}
    />
  );
}

function ThreadBar({ thread }: { readonly thread: Thread }) {
  const facts = usePlanFacts(thread, null);
  const builders = useBuilders(thread);
  const planning = usePlanning(thread);
  const setPlan = useSetPlan(thread, null);
  const [reading, setReading] = useState<PlanVersion | null>(null);
  // Plan goes off before the turn starts. The bar waits for the turn, and is still there without one.
  const [held, setHeld] = useState<OpenBar | null>(null);
  const bar = held ?? planBar(facts);
  const buildFrom =
    (from: OpenBar): Planning["build"] =>
    async (...order) => {
      setHeld(from);
      const isBuilding = await planning.build(...order);
      setHeld(null);
      return isBuilding;
    };
  const read = (number: number | null) => {
    const plan = facts.versions.find((version) => version.number === number);
    return plan === undefined ? null : () => setReading(plan);
  };
  return (
    <>
      {bar?.kind === "building" ? <BuildingBar bar={bar} onRead={read(bar.number)} /> : null}
      {bar?.kind === "cannotPlan" ? <CannotPlanBar onOff={() => void setPlan("default")} /> : null}
      {(bar?.kind === "ready" || bar?.kind === "waiting") && builders !== null ? (
        <PlanBarView
          key={bar.plan.id}
          bar={bar}
          builders={builders}
          mayAct={facts.mayAct && facts.connected}
          onRead={() => setReading(bar.plan)}
          onBuild={buildFrom(bar)}
        />
      ) : null}
      {reading === null ? null : (
        <Reader
          facts={facts}
          plan={reading}
          builders={builders}
          planning={planning}
          onClose={() => setReading(null)}
        />
      )}
    </>
  );
}

/** Each thread has its own. */
export const PlanBar = ({ thread }: { readonly thread: Thread }) => (
  <ThreadBar key={`${thread.environmentId} ${thread.id}`} thread={thread} />
);
