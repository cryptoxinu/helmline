import { anchored } from "./identity-edits.mjs";

const server = "apps/server/src/orchestration-v2/";
const budget = "packages/provider-core/src/server/handoffBudget.ts";

export const edits = [
  // What a handoff says first: packages/provider-core/src/fork/handoff. Upstream's own picks
  // stay below and find nothing left to add.
  anchored(
    "handoff-order-import",
    budget,
    'import * as Config from "effect/Config";',
    `import * as Config from "effect/Config";
import { changedFiles, childSummary, handoffOrder, isLiveDelegate } from "../fork/handoff/adapters/order.ts";
export { shortChild } from "../fork/handoff/adapters/order.ts";`,
  ),
  anchored(
    "handoff-order",
    budget,
    "  tryAdd(messages.findLastIndex(isInstruction));",
    `  const order = handoffOrder(messages, input.budget, isInstruction);
  for (const index of order) tryAdd(index);
  // Neighbours share labels, so the full labels reserved above leave room for more. A late pick
  // can come between two neighbours, so it goes again if that costs too much.
  const reserved = selected.size;
  const spent = () =>
    historyCost(
      messages.filter((_, index) => selected.has(index)),
      contextFor(messages.length, maxOmitted, widestIds, true),
    );
  remaining = input.budget - spent();
  for (const index of order) tryAdd(index);
  while (selected.size > reserved && spent() > input.budget)
    selected.delete([...selected].at(-1)!);
  remaining = 0;
  tryAdd(messages.findLastIndex(isInstruction));`,
  ),
  anchored(
    "handoff-labels",
    budget,
    `  const sameRun =
    message.runId !== null &&
    previous?.runId === message.runId &&
    previous.threadId === message.threadId &&
    previous.providerThreadId === message.providerThreadId;
  const source = sameRun
    ? "same thread and run"
    :`,
    `  const sameThread =
    previous?.threadId === message.threadId &&
    previous.providerThreadId === message.providerThreadId;
  const sameRun = sameThread && message.runId !== null && previous.runId === message.runId;
  const source = sameRun
    ? "same thread and run"
    : sameThread
      ? \`same thread; run=\${message.runId ?? "imported"}\`
      :`,
  ),
  anchored(
    "handoff-files",
    budget,
    "no foreign tool calls are replayed.`,\n  ].join",
    "no foreign tool calls are replayed.`,\n    ...changedFiles(input.items),\n  ].join",
  ),
  anchored(
    "handoff-child",
    budget,
    '    case "proposed_plan":\n      text = item.markdown;',
    `    case "subagent":
      if (isLiveDelegate(item)) return null;
      text = childSummary(item);
      break;
    case "proposed_plan":
      text = item.markdown;`,
  ),
  anchored(
    "handoff-child-read",
    server + "ProjectionStore.ts",
    '  "proposed_plan",\n] as const satisfies ReadonlyArray<OrchestrationV2TurnItem["type"]>;',
    '  "proposed_plan",\n  "subagent",\n] as const satisfies ReadonlyArray<OrchestrationV2TurnItem["type"]>;',
  ),
  anchored(
    "handoff-child-limit",
    server + "ProjectionStore.ts",
    '  "file_change",\n] satisfies ReadonlyArray<(typeof HANDOFF_HISTORY_ITEM_TYPES)[number]>);',
    '  "file_change",\n  "subagent",\n] satisfies ReadonlyArray<(typeof HANDOFF_HISTORY_ITEM_TYPES)[number]>);',
  ),
  // Upstream blanks both texts, because it never handed subagents over.
  anchored(
    "handoff-child-text",
    server + "ProjectionStore.ts",
    'return { ...task, prompt: "", result: null };',
    "return { ...task, ...shortChild(item) };",
  ),
  anchored(
    "handoff-child-text-import",
    server + "ProjectionStore.ts",
    'import { HANDOFF_COMMAND_OUTPUT_CHARS } from "@t3tools/provider-core/server/handoffBudget";',
    `import { HANDOFF_COMMAND_OUTPUT_CHARS, shortChild } from "@t3tools/provider-core/server/handoffBudget";`,
  ),
];
