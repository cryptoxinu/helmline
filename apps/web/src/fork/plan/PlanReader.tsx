// A plan on its own: read it, look at another version or at what changed, and build that version.
import {
  buildLabel,
  type BuildExtras,
  NO_EXTRAS,
  type PlanVersion,
  versionState,
} from "@t3tools/fork-core/plan";
import { useState } from "react";

import type { Builders, ScopedThreadRef } from "../adapters/plan";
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

export type OnBuild = (
  plan: PlanVersion,
  choice: Builders["usual"],
  extras: BuildExtras,
) => Promise<void>;

export interface PlanReaderProps {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | undefined;
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly startAt: PlanVersion;
  readonly startWithChanges: boolean;
  /** Null while nothing can be built. */
  readonly builders: Builders | null;
  readonly onBuild: OnBuild;
  readonly onClose: () => void;
}

export function PlanReader(props: PlanReaderProps) {
  const { threadRef, cwd, versions, startAt, builders, onBuild, onClose } = props;
  const [id, setId] = useState(startAt.id);
  const [isComparing, setComparing] = useState(props.startWithChanges);
  const state = versionState(versions, id, null) ?? versionState(versions, startAt.id, null);
  if (state === null) return null;
  const { plan, older } = state;
  const build = () => {
    if (builders === null) return;
    onClose();
    void onBuild(plan, builders.usual, NO_EXTRAS);
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Plan</DialogTitle>
          <div className="flex flex-wrap items-center gap-1">
            {versions.length < 2
              ? null
              : versions
                  .filter(({ status }) => status !== "draft")
                  .toReversed()
                  .map((version) => (
                    <Button
                      key={version.id}
                      type="button"
                      size="xs"
                      variant={version.id === plan.id ? "secondary" : "ghost"}
                      aria-pressed={version.id === plan.id}
                      onClick={() => setId(version.id)}
                    >
                      Version {version.number}
                    </Button>
                  ))}
            {older === null ? null : (
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="ms-auto"
                onClick={() => setComparing(!isComparing)}
              >
                {isComparing ? "Whole plan" : "What changed"}
              </Button>
            )}
          </div>
        </DialogHeader>
        <DialogPanel>
          {isComparing && older !== null ? (
            <PlanChanges older={older} newer={plan} />
          ) : (
            <Markdown text={plan.markdown} cwd={cwd} threadRef={threadRef} />
          )}
        </DialogPanel>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
          {builders === null ? null : (
            <Button type="button" onClick={build}>
              {buildLabel(builders.usual)}
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
