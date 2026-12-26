// Below a plan in the conversation: which version it is, what became of it, and the way into it.
import { versionState } from "@t3tools/fork-core/plan";
import { useState } from "react";

import { type ScopedThreadRef, useBuilders, usePlansOf } from "../adapters/plan";
import { usePlanning } from "../adapters/planCommands";
import { Button } from "../kit/settings";
import { PlanReader } from "./PlanReader";

function Footnote(props: { readonly planId: string; readonly threadRef: ScopedThreadRef }) {
  const { planId, threadRef } = props;
  const { versions, work, mayBuild, cwd } = usePlansOf(threadRef);
  const builders = useBuilders(threadRef);
  const { build, change } = usePlanning(threadRef);
  const [reading, setReading] = useState<"text" | "changes" | null>(null);
  const said = versionState(versions, planId, work);
  if (said === null) return null;
  const { plan, count, state, older } = said;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1 px-2 text-xs text-muted-foreground">
      <span className="me-1">
        {count > 1 ? `Version ${plan.number} of ${count} · ` : ""}
        {state}
      </span>
      {older === null ? null : (
        <Button type="button" size="xs" variant="ghost" onClick={() => setReading("changes")}>
          What changed
        </Button>
      )}
      <Button type="button" size="xs" variant="ghost" onClick={() => setReading("text")}>
        Open
      </Button>
      {reading === null ? null : (
        <PlanReader
          threadRef={threadRef}
          cwd={cwd}
          versions={versions}
          work={work}
          startAt={plan}
          startWithChanges={reading === "changes"}
          builders={mayBuild ? builders : null}
          onBuild={build}
          onChange={change}
          onClose={() => setReading(null)}
        />
      )}
    </div>
  );
}

export function PlanFootnote(props: {
  readonly planId: string;
  readonly threadRef: ScopedThreadRef | null;
}) {
  const { planId, threadRef } = props;
  return threadRef === null ? null : <Footnote planId={planId} threadRef={threadRef} />;
}
