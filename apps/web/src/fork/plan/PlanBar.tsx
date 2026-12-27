// The bar on top of the message box: a plan is ready, with Build in reach, or is being built.
import {
  type Bar,
  planBar,
  type PlanVersion,
  progressWords,
  readyWords,
} from "@t3tools/fork-core/plan";
import {
  buildLabel,
  type BuildExtras,
  NO_EXTRAS,
  partOf,
  restOf,
} from "@t3tools/fork-core/planBuild";
import { planSteps } from "@t3tools/fork-core/planSteps";
import { ListChecksIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import {
  type Builders,
  type PlanTarget,
  scopedThreadKey,
  useBuilders,
  usePlanFacts,
  usePlansOf,
  useSetPlan,
} from "../adapters/plan";
import { usePlanning } from "../adapters/planCommands";
import { ComposerBanner } from "../kit/composer";
import { Group } from "../kit/menu";
import { Button } from "../kit/settings";
import { BuildMenu } from "./BuildMenu";
import { BuildNote } from "./BuildNote";
import { BuildSteps } from "./BuildSteps";
import { PlanReader } from "./PlanReader";

type Choice = Builders["usual"];
type OpenBar = Extract<Bar, { kind: "ready" | "waiting" }>;

const waitingWords = (count: number) =>
  count === 1 ? "Your waiting message goes first" : `Your ${count} waiting messages go first`;

const versionWords = (number: number | null) =>
  number !== null && number > 1 ? `Version ${number}` : null;

const detailOf = (bar: OpenBar) =>
  bar.kind === "waiting" ? waitingWords(bar.count) : readyWords(bar);

function BarRow(props: {
  readonly title: string;
  readonly version: string | null;
  readonly detail: string;
  readonly children?: ReactNode;
}) {
  const { title, version, detail, children } = props;
  return (
    <ComposerBanner.Root role="region" aria-label="Plan">
      <ComposerBanner.Row>
        <ComposerBanner.Icon>
          <ListChecksIcon />
        </ComposerBanner.Icon>
        <ComposerBanner.Content>
          <span className="shrink-0 font-medium">{title}</span>
          {version === null ? null : (
            <>
              <ComposerBanner.Separator />
              <span className="shrink-0">{version}</span>
            </>
          )}
          <span className="ms-1 min-w-0 truncate text-muted-foreground">{detail}</span>
        </ComposerBanner.Content>
        {children === undefined ? null : (
          <ComposerBanner.Actions className="flex-nowrap">{children}</ComposerBanner.Actions>
        )}
      </ComposerBanner.Row>
    </ComposerBanner.Root>
  );
}

const OpenButton = ({ onClick }: { readonly onClick: () => void }) => (
  <Button type="button" size="xs" variant="ghost" onClick={onClick}>
    Open
  </Button>
);

/** How far the agent's own task list is, and what it does now. */
export function BuildingBar(props: {
  readonly bar: Extract<Bar, { kind: "building" }>;
  /** Null for a plan of another thread. */
  readonly onRead: (() => void) | null;
}) {
  const { number, progress } = props.bar;
  const detail = progressWords(progress) ?? "";
  return (
    <ComposerBanner.Attachment>
      <BarRow
        title={props.bar.orchestrated ? "Orchestrating the plan" : "Building the plan"}
        version={versionWords(number)}
        detail={detail}
      >
        {props.onRead === null ? undefined : <OpenButton onClick={props.onRead} />}
      </BarRow>
    </ComposerBanner.Attachment>
  );
}

function CannotPlanBar({ onOff }: { readonly onOff: () => void }) {
  return (
    <ComposerBanner.Attachment>
      <BarRow title="This agent cannot plan" version={null} detail="Choose another model, or">
        <Button type="button" size="xs" variant="outline" onClick={onOff}>
          Turn Plan off
        </Button>
      </BarRow>
    </ComposerBanner.Attachment>
  );
}

export function PlanBarView(props: {
  readonly bar: OpenBar;
  readonly builders: Builders;
  readonly mayAct: boolean;
  readonly onRead: () => void;
  readonly onBuild: (choice: Choice, extras: BuildExtras) => Promise<boolean>;
}) {
  const { bar, builders, mayAct, onRead, onBuild } = props;
  const [building, setBuilding] = useState(false);
  const [asking, setAsking] = useState<"note" | "steps" | null>(null);
  const rest = restOf(bar.kind === "ready" ? bar.parts : null);
  const label = buildLabel(builders.usual, rest);
  // Also for a dialog that was open when a message began to wait.
  const isDisabled = building || !mayAct || bar.kind === "waiting";
  const left = rest ?? { steps: planSteps(bar.plan.markdown), done: [], isLast: true };
  const build = async (choice: Choice, extras: Partial<BuildExtras> = {}) => {
    setBuilding(true);
    const isBuilding = await onBuild(choice, { ...NO_EXTRAS, part: rest, ...extras });
    setBuilding(false);
    // What was written or picked is still there when nothing started.
    if (isBuilding) setAsking(null);
  };
  return (
    <ComposerBanner.Attachment>
      <BarRow title="Plan ready" version={versionWords(bar.plan.number)} detail={detailOf(bar)}>
        {bar.kind === "waiting" ? undefined : (
          <>
            <OpenButton onClick={onRead} />
            <Group>
              <Button
                type="button"
                size="xs"
                disabled={isDisabled}
                onClick={() => void build(builders.usual)}
              >
                {label}
              </Button>
              <BuildMenu
                builders={builders}
                disabled={isDisabled}
                onStart={(orchestrate) => void build(builders.usual, { orchestrate })}
                onNewThread={() => void build(builders.elsewhere)}
                onNote={() => setAsking("note")}
                onSteps={left.steps.length < 2 ? null : () => setAsking("steps")}
              />
            </Group>
          </>
        )}
      </BarRow>
      {asking === "note" ? (
        <BuildNote
          buildLabel={label}
          disabled={isDisabled}
          onClose={() => setAsking(null)}
          onBuild={(note) => void build(builders.usual, { note })}
        />
      ) : null}
      {asking === "steps" ? (
        <BuildSteps
          steps={left.steps}
          disabled={isDisabled}
          onClose={() => setAsking(null)}
          onBuild={(picked) => void build(builders.usual, { part: partOf(picked, left) })}
        />
      ) : null}
    </ComposerBanner.Attachment>
  );
}

function ThreadBar(props: Omit<PlanTarget, "draftId">) {
  const { threadRef } = props;
  const facts = usePlanFacts({ ...props, draftId: null });
  const { cwd } = usePlansOf(threadRef);
  const builders = useBuilders(threadRef);
  const { build, change } = usePlanning(threadRef);
  const setPlan = useSetPlan(threadRef, null);
  const [reading, setReading] = useState<PlanVersion | null>(null);
  // Plan goes off before the turn starts. The bar waits for the turn, and is still there without one.
  const [held, setHeld] = useState<OpenBar | null>(null);
  const bar = held ?? planBar(facts);
  const mayAct = facts.mayAct && facts.connected;
  const buildHere = async (
    from: OpenBar,
    ...[plan, choice, extras]: Parameters<typeof build>
  ): Promise<boolean> => {
    setHeld(from);
    const isBuilding = await build(plan, choice, extras);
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
          // Another plan starts with an empty note.
          key={bar.plan.id}
          bar={bar}
          builders={builders}
          mayAct={mayAct}
          onRead={() => setReading(bar.plan)}
          onBuild={(choice, extras) => buildHere(bar, bar.plan, choice, extras)}
        />
      ) : null}
      {reading === null ? null : (
        <PlanReader
          threadRef={threadRef}
          cwd={cwd}
          versions={facts.versions}
          work={facts.work}
          startAt={reading}
          startWithChanges={false}
          builders={mayAct && !facts.working && facts.waiting === 0 ? builders : null}
          onBuild={build}
          onChange={change}
          onClose={() => setReading(null)}
        />
      )}
    </>
  );
}

/** Each thread has its own; upstream keeps the message box while it changes threads. */
export const PlanBar = (props: Omit<PlanTarget, "draftId">) => (
  <ThreadBar key={scopedThreadKey(props.threadRef)} {...props} />
);
