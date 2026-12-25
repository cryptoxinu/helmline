// The bar on top of the message box: a plan is ready, with Build in reach, or is being built.
import {
  type Bar,
  buildLabel,
  type BuildExtras,
  NO_EXTRAS,
  planBar,
  type PlanVersion,
} from "@t3tools/fork-core/plan";
import { planSteps } from "@t3tools/fork-core/planSteps";
import { ListChecksIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import {
  type Builders,
  type PlanTarget,
  useBuild,
  useBuilders,
  usePlanFacts,
  usePlansOf,
} from "../adapters/plan";
import { ComposerBanner } from "../kit/composer";
import { Group } from "../kit/menu";
import { Button } from "../kit/settings";
import { BuildMenu } from "./BuildMenu";
import { BuildNote } from "./BuildNote";
import { BuildSteps } from "./BuildSteps";
import { PlanReader } from "./PlanReader";

type Choice = Builders["usual"];

const waitingWords = (count: number) =>
  count === 1 ? "Your waiting message goes first" : `Your ${count} waiting messages go first`;

const versionWords = (number: number | null) =>
  number !== null && number > 1 ? `Version ${number}` : null;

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
        {children}
      </ComposerBanner.Row>
    </ComposerBanner.Root>
  );
}

/** How far the agent's own task list is. */
export function BuildingBar({ bar }: { readonly bar: Extract<Bar, { kind: "building" }> }) {
  const { number, progress } = bar;
  const detail = progress === null ? "" : `${progress.done} of ${progress.total} steps done`;
  return (
    <ComposerBanner.Attachment>
      <BarRow title="Building the plan" version={versionWords(number)} detail={detail} />
    </ComposerBanner.Attachment>
  );
}

export function PlanBarView(props: {
  readonly bar: Exclude<Bar, { kind: "building" }>;
  readonly builders: Builders;
  readonly mayAct: boolean;
  readonly onRead: () => void;
  readonly onBuild: (choice: Choice, extras: BuildExtras) => Promise<void>;
}) {
  const { bar, builders, mayAct, onRead, onBuild } = props;
  const [building, setBuilding] = useState(false);
  const [asking, setAsking] = useState<"note" | "steps" | null>(null);
  const label = buildLabel(builders.usual);
  const isDisabled = building || !mayAct;
  const steps = planSteps(bar.plan.markdown);
  const build = async (choice: Choice, extras: Partial<BuildExtras> = {}) => {
    setAsking(null);
    setBuilding(true);
    await onBuild(choice, { ...NO_EXTRAS, ...extras });
    setBuilding(false);
  };
  return (
    <ComposerBanner.Attachment>
      <BarRow
        title="Plan ready"
        version={versionWords(bar.plan.number)}
        detail={bar.kind === "waiting" ? waitingWords(bar.count) : "Reply to change it"}
      >
        {bar.kind === "waiting" ? null : (
          <ComposerBanner.Actions className="flex-nowrap">
            <Button type="button" size="xs" variant="ghost" onClick={onRead}>
              Read
            </Button>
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
                onNewThread={() => void build(builders.elsewhere)}
                onNote={() => setAsking("note")}
                onSteps={steps.length === 0 ? null : () => setAsking("steps")}
              />
            </Group>
          </ComposerBanner.Actions>
        )}
      </BarRow>
      {asking === "note" ? (
        <BuildNote
          buildLabel={label}
          onClose={() => setAsking(null)}
          onBuild={(note) => void build(builders.usual, { note })}
        />
      ) : null}
      {asking === "steps" ? (
        <BuildSteps
          steps={steps}
          onClose={() => setAsking(null)}
          onBuild={(picked) => void build(builders.usual, { steps: picked })}
        />
      ) : null}
    </ComposerBanner.Attachment>
  );
}

export function PlanBar(props: Omit<PlanTarget, "draftId">) {
  const { threadRef } = props;
  const facts = usePlanFacts({ ...props, draftId: null });
  const { cwd } = usePlansOf(threadRef);
  const builders = useBuilders(threadRef);
  const build = useBuild(threadRef);
  const [reading, setReading] = useState<PlanVersion | null>(null);
  const bar = planBar(facts);
  if (bar?.kind === "building") return <BuildingBar bar={bar} />;
  if (bar === null || builders === null) return null;
  const mayAct = facts.mayAct && facts.connected;
  return (
    <>
      <PlanBarView
        // Another plan starts with an empty note.
        key={bar.plan.id}
        bar={bar}
        builders={builders}
        mayAct={mayAct}
        onRead={() => setReading(bar.plan)}
        onBuild={(choice, extras) => build(bar.plan, choice, extras)}
      />
      {reading === null ? null : (
        <PlanReader
          threadRef={threadRef}
          cwd={cwd}
          versions={facts.versions}
          startAt={reading}
          startWithChanges={false}
          builders={mayAct && bar.kind === "ready" ? builders : null}
          onBuild={build}
          onClose={() => setReading(null)}
        />
      )}
    </>
  );
}
