// A plan on its own: read it, look at another version or at what changed, ask for changes, or build it.
import { type PlanVersion, type PlanWork, versionState } from "@t3tools/fork-core/plan";
import { buildLabel, NO_EXTRAS, restOf } from "@t3tools/fork-core/planBuild";
import { hasChanges, planChanges, readable } from "@t3tools/fork-core/planChanges";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import type { Builders } from "../adapters/plan";
import type { Planning } from "../adapters/planCommands";
import { Button } from "../kit/Button";
import { Text } from "../kit/Card";
import { ChangedLine, Markdown } from "../kit/reading";
import { Sheet } from "../kit/Sheet";
import { TextField } from "../kit/TextField";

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
  readonly work: PlanWork;
  readonly startAt: PlanVersion;
  readonly startWithChanges: boolean;
  /** Null while nothing can be built. */
  readonly builders: Builders | null;
  readonly onBuild: Planning["build"];
  readonly onChange: Planning["change"];
  readonly onClose: () => void;
}

function Versions(props: {
  readonly versions: ReadonlyArray<PlanVersion>;
  readonly shown: string;
  readonly onPick: (id: string) => void;
  /** Null when there is nothing to compare with. */
  readonly compare: { readonly isOn: boolean; readonly onToggle: () => void } | null;
}) {
  const { versions, shown, onPick, compare } = props;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="grow-0"
      contentContainerClassName="gap-2 px-5 pb-3"
    >
      {compare === null ? null : (
        <Button
          size="compact"
          label={compare.isOn ? "Whole plan" : "What changed"}
          onPress={compare.onToggle}
        />
      )}
      {versions
        .filter(({ status }) => status !== "draft")
        .reverse()
        .map(({ id, number }) => (
          <Button
            key={id}
            size="compact"
            tone={id === shown ? "contrast" : "text"}
            label={`Version ${number}`}
            onPress={() => onPick(id)}
          />
        ))}
    </ScrollView>
  );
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
  return (
    <View className="gap-3">
      {onChange === null ? null : (
        <TextField
          multiline
          accessibilityLabel="What should change?"
          placeholder="What should change?"
          className="max-h-32"
          value={wish}
          onChangeText={onWish}
        />
      )}
      {onChange === null || text === "" ? (
        <Button
          fullWidth
          tone="contrast"
          disabled={isBusy || buildLabel === null}
          label={buildLabel ?? "Build"}
          onPress={() => void run(onBuild)}
        />
      ) : (
        <Button
          fullWidth
          tone="contrast"
          disabled={isBusy || buildLabel === null}
          label="Send changes"
          onPress={() => void run(() => onChange(text))}
        />
      )}
    </View>
  );
}

export function PlanReader(props: PlanReaderProps) {
  const { versions, work, startAt, builders, onBuild, onChange, onClose } = props;
  const [id, setId] = useState(startAt.id);
  const [isComparing, setComparing] = useState(props.startWithChanges);
  // Kept here, so that it outlasts a lost connection.
  const [wish, setWish] = useState("");
  const shown = versionState(versions, id, work) ?? versionState(versions, startAt.id, work);
  if (shown === null) return null;
  const { plan, older, count, parts } = shown;
  const isNewest = versions.findLast(({ status }) => status !== "draft") === plan;
  const part = restOf(parts);
  const build = async () =>
    builders !== null && onBuild(plan, builders.usual, { ...NO_EXTRAS, part });
  const compare = { isOn: isComparing, onToggle: () => setComparing(!isComparing) };
  return (
    <Sheet
      title="Plan"
      onClose={onClose}
      top={
        count < 2 ? null : (
          <Versions
            versions={versions}
            shown={plan.id}
            onPick={setId}
            compare={older === null ? null : compare}
          />
        )
      }
      bottom={
        builders === null && wish === "" ? null : (
          <NextStep
            buildLabel={builders && buildLabel(builders.usual, part)}
            wish={wish}
            onWish={setWish}
            onChange={isNewest ? onChange : null}
            onBuild={build}
            onDone={onClose}
          />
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
