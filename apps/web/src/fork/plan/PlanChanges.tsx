import { hasChanges, planChanges, readable } from "@t3tools/fork-core/planChanges";

import { ChangedLine } from "../kit/reading";

/** The newer text, with what is new and what is gone marked in place. */
export function PlanChanges(props: { readonly older: string; readonly newer: string }) {
  const lines = planChanges(props.older, props.newer);
  if (lines === null)
    return <p className="text-sm text-muted-foreground">This plan is too long to compare.</p>;
  if (!hasChanges(lines))
    return <p className="text-sm text-muted-foreground">The words are the same as before.</p>;
  return (
    <div>
      {lines.map(({ kind, text }, index) => (
        // The lines of two finished versions never move.
        // oxlint-disable-next-line react/no-array-index-key
        <ChangedLine key={index} kind={kind} {...readable(text)} />
      ))}
    </div>
  );
}
