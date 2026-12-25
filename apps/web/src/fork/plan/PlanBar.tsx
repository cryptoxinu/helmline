// "Plan ready" on top of the message box, with Build in reach however long the plan is.
import { type Bar, buildLabel, planBar } from "@t3tools/fork-core/plan";
import { ListChecksIcon } from "lucide-react";
import { useState } from "react";

import {
  type Builders,
  type PlanTarget,
  useBuild,
  useBuilders,
  usePlanFacts,
} from "../adapters/plan";
import { ComposerBanner } from "../kit/composer";
import { Button } from "../kit/settings";
import { Group } from "../kit/menu";
import { BuildMenu } from "./BuildMenu";
import { BuildNote } from "./BuildNote";

type Choice = Builders["usual"];

const waitingWords = (count: number) =>
  count === 1 ? "Your waiting message goes first" : `Your ${count} waiting messages go first`;

export function PlanBarView(props: {
  readonly bar: Bar;
  readonly builders: Builders;
  readonly mayAct: boolean;
  readonly onBuild: (choice: Choice, note: string) => Promise<void>;
}) {
  const { bar, builders, mayAct, onBuild } = props;
  const [building, setBuilding] = useState(false);
  const [noting, setNoting] = useState(false);
  const label = buildLabel(builders.usual);
  const isDisabled = building || !mayAct;
  const build = async (choice: Choice, note = "") => {
    setNoting(false);
    setBuilding(true);
    await onBuild(choice, note);
    setBuilding(false);
  };
  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root role="region" aria-label="Plan">
        <ComposerBanner.Row>
          <ComposerBanner.Icon>
            <ListChecksIcon />
          </ComposerBanner.Icon>
          <ComposerBanner.Content>
            <span className="shrink-0 font-medium">Plan ready</span>
            {bar.plan.number > 1 ? (
              <>
                <ComposerBanner.Separator />
                <span className="shrink-0">Version {bar.plan.number}</span>
              </>
            ) : null}
            <span className="ms-1 min-w-0 truncate text-muted-foreground">
              {bar.kind === "waiting" ? waitingWords(bar.count) : "Reply to change it"}
            </span>
          </ComposerBanner.Content>
          {bar.kind === "waiting" ? null : (
            <ComposerBanner.Actions className="flex-nowrap">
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
                  onNote={() => setNoting(true)}
                />
              </Group>
            </ComposerBanner.Actions>
          )}
        </ComposerBanner.Row>
      </ComposerBanner.Root>
      {noting ? (
        <BuildNote
          buildLabel={label}
          onClose={() => setNoting(false)}
          onBuild={(note) => void build(builders.usual, note)}
        />
      ) : null}
    </ComposerBanner.Attachment>
  );
}

export function PlanBar(props: Omit<PlanTarget, "draftId">) {
  const facts = usePlanFacts({ ...props, draftId: null });
  const builders = useBuilders(props.threadRef);
  const build = useBuild(props.threadRef);
  const bar = planBar(facts);
  if (bar === null || builders === null) return null;
  return (
    <PlanBarView
      // Another plan starts with an empty note.
      key={bar.plan.id}
      bar={bar}
      builders={builders}
      mayAct={facts.mayAct && facts.connected}
      onBuild={(choice, note) => build(bar.plan, choice, note)}
    />
  );
}
