import { anchored } from "./identity-edits.mjs";

const server = "apps/server/src/orchestration-v2/";
const web = "apps/web/src/components/chat/V2LifecycleRow.tsx";
const phone = "apps/mobile/src/features/threads/thread-handoff-row.tsx";
const feed = "apps/mobile/src/features/threads/ThreadFeed.tsx";
const receipt = "@t3tools/fork-core/handoff/receipt";
const test = "assert.deepEqual(durable.delivery?.omittedItemIds, [oversized.itemId]);";
const preview = "gt`Context handoff pending`";

export const edits = [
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
    "handoff-web-memo",
    web,
    'import { use, type ReactNode } from "react";',
    'import { use, useMemo, type ReactNode } from "react";',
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
    `  const select = useMemo(() => receiptFor(item.contextHandoffId), [item.contextHandoffId]);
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
