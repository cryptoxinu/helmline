// Beside "Working for": how many agents are at work, and on a click which ones. Their rows stay
// where they were started, which is far above once you have sent a message meanwhile.
import { type ScopedThreadRef, useAgentCount, useAgentsAtWork } from "../adapters/agents";
import {
  AgentRow,
  useTimelineThread,
  WorkingLine,
  type WorkingRowProps,
} from "../adapters/workingRow";
import { PopoverButton } from "../kit/PopoverButton";

export function WorkingRow({ row }: WorkingRowProps) {
  const threadRef = useTimelineThread();
  return threadRef === null ? (
    <WorkingLine row={row} quiet={false} />
  ) : (
    <WithAgents row={row} threadRef={threadRef} />
  );
}

function WithAgents({ row, threadRef }: WorkingRowProps & { readonly threadRef: ScopedThreadRef }) {
  const count = useAgentCount(threadRef);
  if (count === 0) return <WorkingLine row={row} quiet={false} />;
  // The number is on our button, so T3's own beside the time would say it twice.
  return (
    <div className="relative">
      <WorkingLine row={row} quiet />
      <PopoverButton
        label={count === 1 ? "1 active agent" : `${count} active agents`}
        title="Active agents"
        className="absolute end-0 top-1"
      >
        <AgentList threadRef={threadRef} />
      </PopoverButton>
    </div>
  );
}

function AgentList({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  return (
    <div className="max-h-80 w-[min(40rem,calc(100vw-4rem))] overflow-y-auto">
      {useAgentsAtWork(threadRef).map((item) => (
        <AgentRow key={item.id} threadRef={threadRef} item={item} />
      ))}
    </div>
  );
}
