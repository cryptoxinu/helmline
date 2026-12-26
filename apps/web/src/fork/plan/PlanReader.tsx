// A plan on its own: read it, look at another version or at what changed, ask for changes, or build it.
import { type PlanVersion, type PlanWork, versionState } from "@t3tools/fork-core/plan";
import { buildLabel, NO_EXTRAS, restOf } from "@t3tools/fork-core/planBuild";
import { useState } from "react";

import type { Builders, ScopedThreadRef } from "../adapters/plan";
import type { Planning } from "../adapters/planCommands";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../kit/dialog";
import { Textarea } from "../kit/menu";
import { Markdown } from "../kit/reading";
import { Button } from "../kit/settings";
import { PlanChanges } from "./PlanChanges";

export interface PlanReaderProps {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | undefined;
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly work: PlanWork;
  readonly startAt: PlanVersion;
  readonly startWithChanges: boolean;
  /** Null while nothing can be built. */
  readonly builders: Builders | null;
  readonly onBuild: Planning["build"];
  readonly onChange: Planning["change"];
  readonly onClose: () => void;
}

function VersionTabs(props: {
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly shown: string;
  readonly onPick: (id: string) => void;
}) {
  const finished = props.versions.filter(({ status }) => status !== "draft");
  if (finished.length < 2) return null;
  return finished.toReversed().map(({ id, number }) => (
    <Button
      key={id}
      type="button"
      size="xs"
      variant={id === props.shown ? "outline" : "ghost-muted"}
      aria-pressed={id === props.shown}
      onClick={() => props.onPick(id)}
    >
      Version {number}
    </Button>
  ));
}

/** Ask for the next version, or build this one. While something is written, only sending it is offered. */
function NextStep(props: {
  /** Null while nothing can be sent. What was written stays. */
  readonly buildLabel: string | null;
  readonly wish: string;
  readonly onWish: (wish: string) => void;
  /** Null for an older version, which nobody changes. */
  readonly onChange: ((text: string) => Promise<boolean>) | null;
  readonly onBuild: () => Promise<boolean>;
  readonly onDone: () => void;
}) {
  const { buildLabel, wish, onWish, onChange, onBuild, onDone } = props;
  const [isBusy, setBusy] = useState(false);
  // The page stays open, with what was written, when nothing started.
  const run = async (start: () => Promise<boolean>) => {
    setBusy(true);
    const isStarted = await start();
    setBusy(false);
    if (isStarted) onDone();
  };
  const text = wish.trim();
  const isChange = onChange !== null && text !== "";
  return (
    <DialogFooter className="sm:items-end">
      <div className="min-w-0 flex-1">
        {onChange === null ? null : (
          <Textarea
            size="sm"
            aria-label="What should change?"
            placeholder="What should change?"
            value={wish}
            onChange={(event) => onWish(event.target.value)}
          />
        )}
      </div>
      <Button
        type="button"
        disabled={isBusy || buildLabel === null}
        onClick={() => void run(isChange ? () => onChange(text) : onBuild)}
      >
        {isChange ? "Send changes" : buildLabel}
      </Button>
    </DialogFooter>
  );
}

export function PlanReader(props: PlanReaderProps) {
  const { threadRef, cwd, versions, work, startAt, builders, onBuild, onChange, onClose } = props;
  const [id, setId] = useState(startAt.id);
  const [isComparing, setComparing] = useState(props.startWithChanges);
  // Kept here, so that it outlasts a lost connection.
  const [wish, setWish] = useState("");
  const shown = versionState(versions, id, work) ?? versionState(versions, startAt.id, work);
  if (shown === null) return null;
  const { plan, older, parts, count } = shown;
  const isNewest = versions.findLast(({ status }) => status !== "draft") === plan;
  const rest = restOf(parts);
  const build = async () =>
    builders !== null && onBuild(plan, builders.usual, { ...NO_EXTRAS, part: rest });
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Plan</DialogTitle>
          <div className="flex flex-wrap items-center gap-1">
            <VersionTabs versions={versions} shown={plan.id} onPick={setId} />
            {count < 2 || older === null ? null : (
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
        {builders === null && wish === "" ? null : (
          <NextStep
            buildLabel={builders && buildLabel(builders.usual, rest)}
            wish={wish}
            onWish={setWish}
            onChange={isNewest ? onChange : null}
            onBuild={build}
            onDone={onClose}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}
