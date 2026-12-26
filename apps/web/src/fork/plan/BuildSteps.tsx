import { stepsLabel } from "@t3tools/fork-core/planBuild";
import type { Step } from "@t3tools/fork-core/planSteps";
import { useState } from "react";

import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../kit/dialog";
import { CheckRow } from "../kit/reading";
import { Button } from "../kit/settings";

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
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Steps to build now</DialogTitle>
          <p className="text-sm text-muted-foreground">The plan stays open for the rest.</p>
        </DialogHeader>
        <DialogPanel>
          {steps.map((step) => (
            <CheckRow
              key={step.id}
              checked={picked.has(step)}
              onChange={(isPicked) => pick(step, isPicked)}
            >
              {step.id}. {step.title}
            </CheckRow>
          ))}
        </DialogPanel>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={disabled || picked.size === 0}
            onClick={() => onBuild(steps.filter((step) => picked.has(step)))}
          >
            {stepsLabel(picked.size)}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
