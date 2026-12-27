// A plan on its own: read it, or only what changed since the version before.
import type { Plan } from "@t3tools/fork-core/plan";
import { hasChanges, planChanges, readable } from "@t3tools/fork-core/planChanges";
import { useState } from "react";
import { View } from "react-native";

import { Button } from "../kit/Button";
import { Text } from "../kit/Card";
import { ChangedLine, Markdown } from "../kit/reading";
import { Sheet } from "../kit/Sheet";

function Changes(props: { readonly older: string; readonly newer: string }) {
  const lines = planChanges(props.older, props.newer);
  if (lines === null) return <Text>This plan is too long to compare.</Text>;
  if (!hasChanges(lines)) return <Text>The words are the same as before.</Text>;
  return lines.map(({ kind, text }, index) => (
    // The lines of two finished versions never move.
    // oxlint-disable-next-line react/no-array-index-key
    <ChangedLine key={index} kind={kind} {...readable(text)} />
  ));
}

export function PlanReader(props: {
  readonly plan: Plan;
  readonly buildLabel: string;
  readonly disabled: boolean;
  readonly onClose: () => void;
  readonly onBuild: () => void;
}) {
  const { plan, buildLabel, disabled, onClose, onBuild } = props;
  const { markdown, before } = plan;
  const [isComparing, setComparing] = useState(false);
  return (
    <Sheet
      title="Plan"
      onClose={onClose}
      bottom={
        <View className="gap-2">
          {before === null ? null : (
            <Button
              fullWidth
              label={isComparing ? "Whole plan" : "What changed"}
              onPress={() => setComparing(!isComparing)}
            />
          )}
          <Button
            fullWidth
            tone="contrast"
            disabled={disabled}
            label={buildLabel}
            onPress={onBuild}
          />
        </View>
      }
    >
      {isComparing && before !== null ? (
        <Changes older={before} newer={markdown} />
      ) : (
        <Markdown text={markdown} />
      )}
    </Sheet>
  );
}
