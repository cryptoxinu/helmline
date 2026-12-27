// A plan on its own: read it, or only what changed since the version before.
import type { Plan } from "@t3tools/fork-core/plan";
import { useState } from "react";

import { type ScopedThreadRef, useThreadFolder } from "../adapters/plan";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../kit/dialog";
import { Markdown } from "../kit/reading";
import { Button } from "../kit/settings";
import { PlanChanges } from "./PlanChanges";

export function PlanReader(props: {
  readonly threadRef: ScopedThreadRef;
  readonly plan: Plan;
  readonly buildLabel: string;
  readonly disabled: boolean;
  readonly onClose: () => void;
  readonly onBuild: () => Promise<void>;
}) {
  const { threadRef, plan, buildLabel, disabled, onClose, onBuild } = props;
  const { markdown, before } = plan;
  const cwd = useThreadFolder(threadRef);
  const [isComparing, setComparing] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Plan</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {isComparing && before !== null ? (
            <PlanChanges older={before} newer={markdown} />
          ) : (
            <Markdown text={markdown} cwd={cwd} threadRef={threadRef} />
          )}
        </DialogPanel>
        <DialogFooter>
          {before === null ? null : (
            <Button
              type="button"
              variant="outline"
              className="me-auto"
              onClick={() => setComparing(!isComparing)}
            >
              {isComparing ? "Whole plan" : "What changed"}
            </Button>
          )}
          <Button type="button" disabled={disabled} onClick={() => void onBuild()}>
            {buildLabel}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
