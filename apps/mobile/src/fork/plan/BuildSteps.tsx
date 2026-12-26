import { chosenSteps, stepsLabel } from "@t3tools/fork-core/planBuild";
import type { Step } from "@t3tools/fork-core/planSteps";
import { useState } from "react";

import { Button } from "../kit/Button";
import { Card, Text } from "../kit/Card";
import { CheckRow } from "../kit/reading";
import { Sheet } from "../kit/Sheet";

/** Part of a plan now. The plan stays open for the rest. */
export function BuildSteps(props: {
  readonly steps: ReadonlyArray<Step>;
  readonly disabled: boolean;
  readonly onClose: () => void;
  readonly onBuild: (steps: ReadonlyArray<Step>) => void;
}) {
  const { steps, disabled, onClose, onBuild } = props;
  // By their ids: the plan is read again while this is open.
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const picked = chosenSteps(steps, ids);
  const pick = ({ id }: Step, isPicked: boolean) => {
    const next = new Set(ids);
    if (isPicked) next.add(id);
    else next.delete(id);
    setIds(next);
  };
  return (
    <Sheet
      title="Steps to build now"
      onClose={onClose}
      bottom={
        <Button
          fullWidth
          tone="contrast"
          disabled={disabled || picked.length === 0}
          label={stepsLabel(picked.length)}
          onPress={() => onBuild(picked)}
        />
      }
    >
      <Text className="px-1 pb-3 text-sm text-foreground-muted">
        The plan stays open for the rest.
      </Text>
      <Card>
        {steps.map((step) => (
          <CheckRow
            key={step.id}
            label={`${step.id}. ${step.title}`}
            checked={ids.has(step.id)}
            onChange={(isPicked) => pick(step, isPicked)}
          />
        ))}
      </Card>
    </Sheet>
  );
}
