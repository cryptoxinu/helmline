// Below a plan in the conversation: which version it is, what became of it, and the way into it.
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

function BuildingReader({ thread, ...reading }: Reading & { readonly thread: Thread }) {
  const builders = useBuilders(thread);
  const { build, change } = usePlanning(thread);
  return <PlanReader {...reading} builders={builders} onBuild={build} onChange={change} />;
}

export function PlanFootnote({ planId, ...place }: PlanPlace & { readonly planId: string }) {
  const { versions, work, builtFrom } = usePlansOf(place);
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
      {reading === null ? null : builtFrom === null ? (
        <PlanReader {...shown} builders={null} onBuild={nothing} onChange={nothing} />
      ) : (
        <BuildingReader {...shown} thread={builtFrom} />
      )}
    </View>
  );
}
