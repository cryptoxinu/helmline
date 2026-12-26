// Below a plan in the conversation: which version it is, what became of it, and the way into it.
import { planPlaceOf, type PlanRow } from "@t3tools/fork-core/adapters/plan";
import { versionState } from "@t3tools/fork-core/plan";
import { useState } from "react";
import { View } from "react-native";

import { type PlanPlace, type Thread, useBuilders, usePlansOf } from "../adapters/plan";
import { usePlanning } from "../adapters/planCommands";
import { Button } from "../kit/Button";
import { Text } from "../kit/Card";
import { PlanReader, type PlanReaderProps } from "./PlanReader";

type Reading = Omit<PlanReaderProps, "builders" | "onBuild" | "onChange">;

const nothing = async () => false;

function BuildingReader(props: Reading & { readonly thread: Thread; readonly mayBuild: boolean }) {
  const { thread, mayBuild, ...reading } = props;
  const builders = useBuilders(thread);
  const { build, change } = usePlanning(thread);
  return (
    <PlanReader
      {...reading}
      builders={mayBuild ? builders : null}
      onBuild={build}
      onChange={change}
    />
  );
}

function Footnote({ planId, ...place }: PlanPlace & { readonly planId: string }) {
  const { versions, work, thread, mayBuild } = usePlansOf(place);
  const [reading, setReading] = useState<"text" | "changes" | null>(null);
  const said = versionState(versions, planId, work);
  if (said === null) return null;
  const { plan, count, state, older } = said;
  const shown: Reading = {
    versions,
    work,
    startAt: plan,
    startWithChanges: reading === "changes",
    onClose: () => setReading(null),
  };
  return (
    <View className="-mt-2 mb-3 flex-row flex-wrap items-center px-1">
      <Text className="mr-1 text-sm text-foreground-muted">
        {count > 1 ? `Version ${plan.number} of ${count} · ` : ""}
        {state}
      </Text>
      {older === null ? null : (
        <Button
          size="compact"
          tone="text"
          label="What changed"
          onPress={() => setReading("changes")}
        />
      )}
      <Button size="compact" tone="text" label="Open" onPress={() => setReading("text")} />
      {reading === null ? null : thread === null ? (
        <PlanReader {...shown} builders={null} onBuild={nothing} onChange={nothing} />
      ) : (
        <BuildingReader {...shown} thread={thread} mayBuild={mayBuild} />
      )}
    </View>
  );
}

/** Nothing in a copy of a thread: Build would work in the thread that it was copied from. */
export function PlanFootnote(props: {
  readonly environmentId: PlanPlace["environmentId"];
  readonly row: PlanRow;
}) {
  const place = planPlaceOf(props.row);
  return place === null ? null : <Footnote environmentId={props.environmentId} {...place} />;
}
