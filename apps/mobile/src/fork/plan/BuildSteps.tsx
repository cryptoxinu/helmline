import { stepsLabel } from "@t3tools/fork-core/planBuild";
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
  const [picked, setPicked] = useState<ReadonlySet<Step>>(new Set());
  const pick = (step: Step, isPicked: boolean) => {
    const next = new Set(picked);
    if (isPicked) next.add(step);
    else next.delete(step);
    setPicked(next);
  };
  return (
    <Sheet
      title="Steps to build now"
      onClose={onClose}
      bottom={
        <Button
          fullWidth
          tone="contrast"
          disabled={disabled || picked.size === 0}
          label={stepsLabel(picked.size)}
          onPress={() => onBuild(steps.filter((step) => picked.has(step)))}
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
            checked={picked.has(step)}
            onChange={(isPicked) => pick(step, isPicked)}
          />
        ))}
      </Card>
    </Sheet>
  );
}
