import { View } from "react-native";

import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import { agentsInWords, type AgentState, type Bucket } from "@t3tools/fork-core/threads";

const BUCKET_MARKS: Readonly<
  Record<Bucket, { readonly icon: AppSymbolName; readonly tint: string }>
> = {
  needsYou: { icon: "exclamationmark.circle.fill", tint: "accent-warning-foreground" },
  failed: { icon: "xmark.circle.fill", tint: "accent-danger-foreground" },
  working: { icon: "circle.dashed", tint: "accent-foreground" },
  waiting: { icon: "clock", tint: "accent-foreground-muted" },
  done: { icon: "checkmark.circle", tint: "accent-foreground-muted" },
};

export function BucketMark(props: { readonly bucket: Bucket }) {
  const mark = BUCKET_MARKS[props.bucket];
  return <SymbolView name={mark.icon} size={15} tintColorClassName={mark.tint} weight="semibold" />;
}

const SEGMENTS: Readonly<Record<AgentState, string>> = {
  needsYou: "bg-warning-foreground",
  failed: "bg-danger-foreground",
  working: "bg-foreground",
  done: "bg-foreground/25",
};

/** Above this many, a piece stands for a share instead of one subagent. */
const PIECES = 12;

function pieces(agents: ReadonlyArray<AgentState>): ReadonlyArray<AgentState> {
  if (agents.length <= PIECES) return agents;
  const every = agents.length / PIECES;
  const shares = Array.from({ length: PIECES }, (_, index) => agents[Math.floor(index * every)]!);
  // The first piece always shows the most urgent state, so a single question is never lost.
  return [agents[0]!, ...shares.slice(1)];
}

/** One piece per subagent, with the same thing in words beside it. */
export function AgentStrip(props: { readonly agents: ReadonlyArray<AgentState> }) {
  if (props.agents.length === 0) return null;
  return (
    <View className="mt-1.5 flex-row items-center gap-2">
      <View className="flex-row gap-0.5">
        {pieces(props.agents).map((agent, index) => (
          <View
            // oxlint-disable-next-line react/no-array-index-key -- the pieces have no identity of their own
            key={index}
            className={`h-1 rounded-full ${SEGMENTS[agent]}`}
            style={{ width: props.agents.length > 6 ? 10 : 16 }}
          />
        ))}
      </View>
      <AppText className="shrink text-xs text-foreground-muted" numberOfLines={1}>
        {agentsInWords(props.agents)}
      </AppText>
    </View>
  );
}
