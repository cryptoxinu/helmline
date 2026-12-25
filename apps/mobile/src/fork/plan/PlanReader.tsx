// A plan on its own: read it, look at another version or at what changed, and build that version.
import {
  buildLabel,
  type BuildExtras,
  NO_EXTRAS,
  type PlanVersion,
  versionState,
} from "@t3tools/fork-core/plan";
import { hasChanges, planChanges, readable } from "@t3tools/fork-core/planChanges";
import { useState } from "react";
import { ScrollView } from "react-native";

import type { Builders } from "../adapters/plan";
import { Button } from "../kit/Button";
import { Text } from "../kit/Card";
import { ChangedLine, Markdown } from "../kit/reading";
import { Sheet } from "../kit/Sheet";

function Changes(props: { readonly older: PlanVersion; readonly newer: PlanVersion }) {
  const { older, newer } = props;
  const lines = planChanges(older.markdown, newer.markdown);
  if (lines === null) return <Text>This plan is too long to compare.</Text>;
  if (!hasChanges(lines)) return <Text>The words are the same as in version {older.number}.</Text>;
  return lines.map(({ kind, text }, index) => (
    // The lines of two finished versions never move.
    // oxlint-disable-next-line react/no-array-index-key
    <ChangedLine key={index} kind={kind} {...readable(text)} />
  ));
}

export interface PlanReaderProps {
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly startAt: PlanVersion;
  readonly startWithChanges: boolean;
  /** Null while nothing can be built. */
  readonly builders: Builders | null;
  readonly onBuild: (
    plan: PlanVersion,
    choice: Builders["usual"],
    extras: BuildExtras,
  ) => Promise<void>;
  readonly onClose: () => void;
}

export function PlanReader(props: PlanReaderProps) {
  const { versions, startAt, builders, onBuild, onClose } = props;
  const [id, setId] = useState(startAt.id);
  const [isComparing, setComparing] = useState(props.startWithChanges);
  const state = versionState(versions, id, null) ?? versionState(versions, startAt.id, null);
  if (state === null) return null;
  const { plan, older, count } = state;
  const build = () => {
    if (builders === null) return;
    onClose();
    void onBuild(plan, builders.usual, NO_EXTRAS);
  };
  return (
    <Sheet
      title="Plan"
      onClose={onClose}
      top={
        count < 2 ? null : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="grow-0"
            contentContainerClassName="gap-2 px-5 pb-3"
          >
            {older === null ? null : (
              <Button
                size="compact"
                label={isComparing ? "Whole plan" : "What changed"}
                onPress={() => setComparing(!isComparing)}
              />
            )}
            {versions
              .filter(({ status }) => status !== "draft")
              .reverse()
              .map((version) => (
                <Button
                  key={version.id}
                  size="compact"
                  tone={version.id === plan.id ? "contrast" : "text"}
                  label={`Version ${version.number}`}
                  onPress={() => setId(version.id)}
                />
              ))}
          </ScrollView>
        )
      }
      bottom={
        builders === null ? null : (
          <Button fullWidth tone="contrast" label={buildLabel(builders.usual)} onPress={build} />
        )
      }
    >
      {isComparing && older !== null ? (
        <Changes older={older} newer={plan} />
      ) : (
        <Markdown text={plan.markdown} />
      )}
    </Sheet>
  );
}
