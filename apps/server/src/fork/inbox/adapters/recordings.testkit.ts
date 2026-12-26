// Upstream's recordings of agents hold what was sent before the note stood above it.
import type { ProviderReplayTranscript } from "@t3tools/contracts/orchestrationV2";
import { steerText } from "@t3tools/fork-core/steer";

/** @returns the recording with the note above every message that is exactly `steer` */
export const withSteerNote = (
  recording: ProviderReplayTranscript,
  steer: string,
): ProviderReplayTranscript => ({
  ...recording,
  entries: recording.entries.map((entry) =>
    entry.type === "expect_outbound" ? { ...entry, frame: noted(entry.frame, steer) } : entry,
  ),
});

function noted(value: unknown, steer: string): unknown {
  if (value === steer) return steerText(steer);
  if (Array.isArray(value)) return value.map((part) => noted(part, steer));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, noted(part, steer)]));
}
