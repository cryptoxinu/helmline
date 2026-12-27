import { anchored } from "./identity-edits.mjs";

const server = "apps/server/src/orchestration-v2/";
const budget = "packages/provider-core/src/server/handoffBudget.ts";
const web = "apps/web/src/components/chat/V2LifecycleRow.tsx";
const phone = "apps/mobile/src/features/threads/thread-handoff-row.tsx";
const feed = "apps/mobile/src/features/threads/ThreadFeed.tsx";
const receipt = "@t3tools/fork-core/handoff/receipt";
const test = "assert.deepEqual(durable.delivery?.omittedItemIds, [oversized.itemId]);";
const preview = "gt`Context handoff pending`";

export const edits = [
  // What a handoff says first: packages/provider-core/src/server/handoffOrder.ts. Upstream's own picks
  // stay below and find nothing left to add.
  anchored(
    "handoff-order-import",
    budget,
    'import * as Config from "effect/Config";',
    `import * as Config from "effect/Config";
import { changedFiles, childSummary, handoffOrder, isLiveDelegate } from "./handoffOrder.ts";`,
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
  anchored(
    "handoff-count",
    "packages/contracts/src/orchestrationV2.ts",
    "      itemIds: Schema.Array(TurnItemId),",
    "      itemIds: Schema.Array(TurnItemId),\n      omittedCount: Schema.optional(NonNegativeInt),",
  ),
  // Persist the count before event bodies are stripped, once per handoff even for a combined delivery.
  anchored(
    "handoff-total",
    server + "ContextHandoffDelivery.ts",
    "                    omittedItemIds: (handoff.history?.messages ?? [])",
    `                    ...(handoff.history === undefined ? {} : {
                      omittedCount: handoff.history.omittedItems + handoff.history.messages.filter(
                        (message) => omittedItemIds.has(message.itemId),
                      ).length,
                    }),
                    omittedItemIds: (handoff.history?.messages ?? [])`,
  ),
  anchored(
    "handoff-wire",
    server + "WireProjection.ts",
    "            status: delivery.status,",
    `            status: delivery.status,
            ...(delivery.omittedCount === undefined ? {} : { omittedCount: delivery.omittedCount }),`,
  ),
  anchored(
    "handoff-delivery-test",
    server + "ContextHandoffBudget.test.ts",
    test,
    test +
      "\n        assert.equal(projectContextHandoffForWire(durable).delivery?.omittedCount, 2);",
  ),
  anchored(
    "handoff-web-import",
    web,
    'import { useThreadShell, useProject } from "../../state/entities";',
    `import { useThreadShell, useProject, useThreadStructureValue } from "../../state/entities";
import { handoffPreview, receiptFor } from "${receipt}";`,
  ),
  anchored(
    "handoff-web-record",
    web,
    "        endpoints={resolveHandoffEndpoints(item, props.runs)}",
    "        item={item}\n        endpoints={resolveHandoffEndpoints(item, props.runs)}",
  ),
  anchored(
    "handoff-web-read",
    web,
    "function EnvironmentHandoffRow({\n  environmentId,\n  ...props\n}: {",
    `function EnvironmentHandoffRow({
  environmentId,
  item,
  ...props
}: {
  readonly item: Extract<OrchestrationV2TurnItem, {type:"handoff"}>;`,
  ),
  anchored(
    "handoff-web-receipt",
    web,
    "  return <HandoffRow {...props} environmentId={environmentId} providers={providers} />;",
    `  const select = receiptFor(item.contextHandoffId);
  const receipt = useThreadStructureValue(scopeThreadRef(environmentId, item.threadId), select);
  return <HandoffRow {...props} receipt={receipt} environmentId={environmentId} providers={providers} />;`,
  ),
  anchored(
    "handoff-web-prop",
    web,
    "  readonly pending?: boolean;\n  readonly failed?: boolean;",
    "  readonly pending?: boolean;\n  readonly receipt?: string | undefined;\n  readonly failed?: boolean;",
  ),
  anchored(
    "handoff-web-label",
    web,
    "label={props.pending ? gt`Context handoff pending` : gt`Context handoff`}",
    "label={props.pending ? handoffPreview(gt`Context handoff pending`) : props.receipt ?? gt`Context handoff`}",
  ),
  anchored(
    "handoff-mobile-preview-import",
    feed,
    "import { htmlRenderCitation }",
    `import { handoffPreview } from "${receipt}";\nimport { htmlRenderCitation }`,
  ),
  anchored("handoff-mobile-preview", feed, preview, "handoffPreview(" + preview + ")"),
  anchored(
    "handoff-mobile-import",
    phone,
    "import * as Dialog from",
    `import { receiptFor } from "${receipt}";\nimport * as Dialog from`,
  ),
  anchored(
    "handoff-mobile-state",
    phone,
    "  let previous: ReturnType<typeof resolveHandoffEndpoints> | null = null;",
    "  let previous: (HandoffEndpoints & { receipt: string | undefined }) | null = null;",
  ),
  anchored(
    "handoff-mobile-receipt",
    phone,
    "    const next = resolveHandoffEndpoints(item, projection?.runs ?? []);",
    `    const next = {
      ...resolveHandoffEndpoints(item, projection?.runs ?? []),
      receipt: receiptFor(item.contextHandoffId)(projection),
    };`,
  ),
  anchored(
    "handoff-mobile-label",
    phone,
    "label={gt`Context handoff`}",
    "label={endpoints.receipt ?? gt`Context handoff`}",
  ),
];
