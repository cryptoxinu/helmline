import { chosenSteps, stepsLabel } from "@t3tools/fork-core/planBuild";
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
              checked={ids.has(step.id)}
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
            disabled={disabled || picked.length === 0}
            onClick={() => onBuild(picked)}
          >
            {stepsLabel(picked.length)}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
