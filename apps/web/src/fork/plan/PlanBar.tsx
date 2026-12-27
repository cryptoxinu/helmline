// The bar on top of the message box while Plan is on: a plan is ready, with Build in reach.
import { type Bar, planBar, readyWords } from "@t3tools/fork-core/plan";
import { buildLabel } from "@t3tools/fork-core/planBuild";
import { ListChecksIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import {
  type Builders,
  type PlanTarget,
  type ScopedThreadRef,
  scopedThreadKey,
  useBuilders,
  usePlanFacts,
  useSetPlan,
} from "../adapters/plan";
import { useBuild } from "../adapters/planCommands";
import { ComposerBanner } from "../kit/composer";
import { Group } from "../kit/menu";
import { Button } from "../kit/settings";
import { BuildMenu } from "./BuildMenu";
import { BuildNote } from "./BuildNote";
import { PlanReader } from "./PlanReader";

type ReadyBar = Extract<Bar, { kind: "ready" }>;

function BarRow(props: {
  readonly title: string;
  readonly detail: string;
  readonly children: ReactNode;
}) {
  return (
    <ComposerBanner.Root role="region" aria-label="Plan">
      <ComposerBanner.Row>
        <ComposerBanner.Icon>
          <ListChecksIcon />
        </ComposerBanner.Icon>
        <ComposerBanner.Content>
          <span className="shrink-0 font-medium">{props.title}</span>
          <span className="ms-1 min-w-0 truncate text-muted-foreground">{props.detail}</span>
        </ComposerBanner.Content>
        <ComposerBanner.Actions className="flex-nowrap">{props.children}</ComposerBanner.Actions>
      </ComposerBanner.Row>
    </ComposerBanner.Root>
  );
}

export function PlanBarView(props: {
  readonly threadRef: ScopedThreadRef;
  readonly bar: ReadyBar;
  readonly builders: Builders;
  readonly mayAct: boolean;
  readonly onBuild: (note: string) => Promise<boolean>;
}) {
  const { threadRef, bar, builders, mayAct, onBuild } = props;
  const [isBuilding, setBuilding] = useState(false);
  const [open, setOpen] = useState<"plan" | "note" | null>(null);
  const label = buildLabel(builders.usual, builders.planner);
  // Also for a dialog that was open when a message began to wait.
  const isBlocked = isBuilding || !mayAct || bar.waiting > 0 || builders.needsUpdate;
  // Another model can still be chosen.
  const isDisabled = isBlocked || !builders.usual.ready;
  const build = async (note = "") => {
    setBuilding(true);
    const isStarted = await onBuild(note);
    setBuilding(false);
    // What was written is still there when nothing started.
    if (isStarted) setOpen(null);
  };
  const close = () => setOpen(null);
  return (
    <ComposerBanner.Attachment>
      <BarRow title="Plan ready" detail={readyWords(bar.waiting, builders)}>
        <Button type="button" size="xs" variant="ghost" onClick={() => setOpen("plan")}>
          Open
        </Button>
        <Group>
          <Button type="button" size="xs" disabled={isDisabled} onClick={() => void build()}>
            {label}
          </Button>
          <BuildMenu builders={builders} disabled={isBlocked} onNote={() => setOpen("note")} />
        </Group>
      </BarRow>
      {open === "note" ? (
        <BuildNote buildLabel={label} disabled={isDisabled} onClose={close} onBuild={build} />
      ) : null}
      {open === "plan" ? (
        <PlanReader
          threadRef={threadRef}
          plan={bar.plan}
          buildLabel={label}
          disabled={isDisabled}
          onClose={close}
          onBuild={build}
        />
      ) : null}
    </ComposerBanner.Attachment>
  );
}

/** Only a plan that is ready looks through the models. */
function ReadyPlan(props: {
  readonly threadRef: ScopedThreadRef;
  readonly bar: ReadyBar;
  readonly mayAct: boolean;
}) {
  const builders = useBuilders(props.threadRef);
  const build = useBuild(props.threadRef);
  if (builders === null) return null;
  const onBuild = (note: string) => build(props.bar.plan, builders, note);
  return <PlanBarView {...props} builders={builders} onBuild={onBuild} />;
}

function ThreadBar(props: Omit<PlanTarget, "draftId">) {
  const { threadRef } = props;
  const facts = usePlanFacts({ ...props, draftId: null });
  const setPlan = useSetPlan(threadRef, null);
  const bar = planBar(facts);
  if (bar === null) return null;
  if (bar.kind === "cannotPlan")
    return (
      <ComposerBanner.Attachment>
        <BarRow title="This agent cannot plan" detail="Choose another model, or">
          <Button type="button" size="xs" variant="outline" onClick={() => void setPlan("default")}>
            Turn Plan off
          </Button>
        </BarRow>
      </ComposerBanner.Attachment>
    );
  return (
    <ReadyPlan
      // Another plan starts with an empty note.
      key={bar.plan.id}
      threadRef={threadRef}
      bar={bar}
      mayAct={facts.mayAct && facts.connected}
    />
  );
}

/** Each thread has its own; upstream keeps the message box while it changes threads. */
export const PlanBar = (props: Omit<PlanTarget, "draftId">) => (
  <ThreadBar key={scopedThreadKey(props.threadRef)} {...props} />
);
