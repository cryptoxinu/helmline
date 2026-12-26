// The hooks of plan mode; see `fork/plan` in each app. Upstream's server plans, but its apps took the switch away and
// every message of theirs put the thread back to building.
import { anchored } from "./identity-edits.mjs";

const SETTINGS = "packages/contracts/src/settings.ts";
const HOSTS =
  "  deviceHosts: SshDeviceHostConfigs.pipe(Schema.withDecodingDefault(Effect.succeed([]))),\n";
const HOSTS_CHANGE = "  deviceHosts: Schema.optionalKey(SshDeviceHostConfigs),\n";

const CHAT = "apps/web/src/components/ChatView.tsx";
const SEND = "apps/web/src/components/chat/useComposerSend.ts";
const CONTROLS = "apps/web/src/components/chat/ComposerControlsBar.tsx";
const COMPOSER = "apps/web/src/components/chat/ChatComposer.tsx";
const CONTROLS_IMPORT = 'import { ComposerControl } from "./ComposerControl";\n';
const READ_ALOUD_IMPORT = 'import { ReadAloudBar } from "./ReadAloudBar";\n';

const PHONE_STATE = "apps/mobile/src/state/use-thread-composer-state.ts";
const PHONE_TASK = "apps/mobile/src/features/threads/new-task-flow-provider.tsx";
const PHONE_COMPOSER = "apps/mobile/src/features/threads/ThreadComposer.tsx";
const PHONE_IMPORT = 'import { ComposerAttachmentButton } from "./ComposerAttachmentButton";\n';

const ROWS = "apps/web/src/components/chat/TimelineAssistantRows.tsx";
const ROWS_IMPORT = 'import { ProposedPlanCard } from "./ProposedPlanCard";\n';
const ASKED = "apps/web/src/components/chat/ComposerPendingUserInputPanel.tsx";
const ASKED_IMPORT = 'import { CheckboxMark } from "../ui/checkbox";\n';
const SIDEBAR = "apps/web/src/components/sidebar/SidebarThreadRow.tsx";
const SIDEBAR_IMPORT =
  'import { ThreadHoverCard, ThreadHoverCardTrigger } from "../ThreadHoverCard";\n';
const PHONE_LOG = "apps/mobile/src/features/threads/thread-work-log.tsx";
const PHONE_ASKED = "apps/mobile/src/features/threads/PendingUserInputCard.tsx";
const PHONE_ASKED_IMPORT = 'import { AppText as Text } from "../../components/ui/AppText";\n';

const INGEST = "apps/server/src/orchestration-v2/ProviderEventIngestor.ts";
const INGEST_IMPORT = 'import { boundFileChangeForStorage } from "./WireProjection.ts";\n';
const INGEST_ITEM = `              return [
                yield* makeDomainEvent(input, {
                  type: "turn-item.updated",
                  threadId: input.event.turnItem.threadId,
`;
const SEVERAL = "apps/web/src/components/chat/useMultipleModelSend.ts";
const OUTBOX = "apps/mobile/src/state/thread-outbox-model.ts";

const PINNED = "interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,\n";

const settings = [
  // The planner and the builder of the last plan, the same on every device.
  anchored(
    "plan-pair",
    SETTINGS,
    HOSTS,
    `${HOSTS}  planPlanner: Schema.NullOr(ModelSelection).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
  planBuilder: Schema.NullOr(ModelSelection).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
`,
  ),
  anchored(
    "plan-pair-change",
    SETTINGS,
    HOSTS_CHANGE,
    `${HOSTS_CHANGE}  planPlanner: Schema.optionalKey(Schema.NullOr(ModelSelection)),
  planBuilder: Schema.optionalKey(Schema.NullOr(ModelSelection)),
`,
  ),
];

const server = [
  anchored(
    "plan-replaces-import",
    INGEST,
    INGEST_IMPORT,
    `${INGEST_IMPORT}import { recordReplaced, stillBuilt } from "../fork/plan/adapters/replaced.ts";\n`,
  ),
  anchored(
    "plan-replaces",
    INGEST,
    INGEST_ITEM,
    `              return [
                ...(yield* recordReplaced(
                  projections.getThreadRecords,
                  input.event.turnItem,
                  (older) =>
                    makeDomainEvent(input, {
                      type: "plan.updated",
                      threadId: older.threadId,
                      payload: older,
                      runId: older.runId,
                      nodeId: older.nodeId,
                    }),
                )),
${INGEST_ITEM.slice(INGEST_ITEM.indexOf("\n") + 1)}`,
  ),
  anchored(
    "plan-stays-built",
    INGEST,
    "                    }\n                  : plan;\n",
    "                    }\n                  : yield* stillBuilt(projections.getPlan, plan);\n",
  ),
];

const mac = [
  // Only the Plan button changes the mode of a thread that has started.
  anchored(
    "plan-send-keeps-mode",
    CHAT,
    /^ {4}if \(input\.interactionMode !== serverThread\.interactionMode\) \{\n[\s\S]*?^ {4}\}\n/m,
    "",
  ),
  anchored(
    "plan-send-keeps-mode-command",
    CHAT,
    /^ {2}const setThreadInteractionMode = useOrchestrationCommand\(threadEnvironment\.setInteractionMode, \{\n[^}]*\}\);\n/m,
    "",
  ),
  anchored(
    "plan-new-thread",
    SEND,
    "                      interactionMode: DEFAULT_INTERACTION_MODE,\n                      branch: activeThreadBranch,",
    "                      interactionMode: activeThread.interactionMode,\n                      branch: activeThreadBranch,",
  ),
  anchored(
    "plan-new-thread-turn",
    SEND,
    "          interactionMode: DEFAULT_INTERACTION_MODE,\n          dispatchMode: turnDispatchMode,",
    "          interactionMode: activeThread.interactionMode,\n          dispatchMode: turnDispatchMode,",
  ),
  // One message to several models at once: each of them plans.
  anchored(
    "plan-several-models-import",
    SEVERAL,
    'import { DEFAULT_INTERACTION_MODE } from "../../types";\n',
    'import { draftMode } from "../../fork/compose";\n',
  ),
  anchored(
    "plan-several-models",
    SEVERAL,
    "interactionMode: DEFAULT_INTERACTION_MODE,",
    "interactionMode: draftMode(draftId),",
    2,
  ),
  // A new thread that is opened beside a planning one builds.
  anchored(
    "plan-not-inherited",
    "apps/web/src/hooks/useHandleNewThread.ts",
    "      carrySourceShell?.interactionMode ??\n",
    "",
  ),
  anchored(
    "plan-button-import",
    CONTROLS,
    CONTROLS_IMPORT,
    `${CONTROLS_IMPORT}import { ComposerControlExtras } from "../../fork/compose";\n`,
  ),
  anchored(
    "plan-button",
    CONTROLS,
    "    <>\n      {composerModelPicker}\n",
    `    <>
      {composerModelPicker}
      <ComposerControlExtras
        threadRef={routeThreadRef}
        draftId={routeKind === "draft" ? draftId : null}
        selection={selectedModelSelection}
        onModel={onProviderModelSelect}
        size={controlSize}
      />
`,
  ),
  anchored(
    "plan-bar-import",
    COMPOSER,
    READ_ALOUD_IMPORT,
    `${READ_ALOUD_IMPORT}import { ComposerTopExtras, useComposerHint } from "../../fork/compose";\n`,
  ),
  // Where the usual words would stand, and after a suggested prompt.
  anchored(
    "plan-hint",
    COMPOSER,
    "  // Offered only where the default placeholder would show",
    `  const composerHint = useComposerHint({
    threadRef: routeThreadRef,
    draftId: routeKind === "draft" ? draftId : null,
    selection: selectedModelSelection,
  });
  // Offered only where the default placeholder would show`,
  ),
  anchored(
    "plan-hint-shown",
    COMPOSER,
    ": (offeredPromptSuggestion ?? m(DEFAULT_COMPOSER_PLACEHOLDER))",
    ": (offeredPromptSuggestion ?? composerHint ?? m(DEFAULT_COMPOSER_PLACEHOLDER))",
  ),
  anchored(
    "plan-bar",
    COMPOSER,
    "          <ReadAloudBar />\n",
    `          <ReadAloudBar />
          {routeKind === "server" ? (
            <ComposerTopExtras threadRef={routeThreadRef} selection={selectedModelSelection} />
          ) : null}
`,
  ),
];

const macReading = [
  anchored(
    "plan-card-import",
    ROWS,
    ROWS_IMPORT,
    `${ROWS_IMPORT}import { PlanCardExtras } from "../../fork/compose";\n`,
  ),
  anchored(
    "plan-card",
    ROWS,
    "          request: ctx.citationRequest,\n          listRef: ctx.listRef,\n        }}\n      />\n    </div>\n",
    "          request: ctx.citationRequest,\n          listRef: ctx.listRef,\n        }}\n      />\n      <PlanCardExtras planId={row.proposedPlan.id} threadRef={ctx.threadRef} />\n    </div>\n",
  ),
  anchored(
    "question-label-import",
    ASKED,
    ASKED_IMPORT,
    `${ASKED_IMPORT}import { OptionLabel } from "../../fork/compose";\n`,
  ),
  anchored(
    "question-label",
    ASKED,
    "                        {option.label}\n",
    "                        <OptionLabel label={option.label} />\n",
  ),
];

const macSidebar = [
  anchored(
    "plan-badge-import",
    SIDEBAR,
    SIDEBAR_IMPORT,
    `${SIDEBAR_IMPORT}import { readyPlanBadge } from "../../fork/compose";\n`,
  ),
  anchored(
    "plan-badge",
    SIDEBAR,
    "  return { status, topStatus, isWoke, isUnread };\n",
    "  return { status, topStatus: readyPlanBadge(status, thread) ?? topStatus, isWoke, isUnread };\n",
  ),
];

const phoneReading = [
  anchored(
    "plan-phone-card-import",
    PHONE_LOG,
    ROWS_IMPORT,
    `${ROWS_IMPORT}import { PlanCardExtras } from "../../fork/compose";\n`,
  ),
  anchored(
    "plan-phone-card",
    PHONE_LOG,
    /^ {6}<ProposedPlanCard\n[\s\S]*?^ {6}\/>\n/m,
    `      <>
$&        <PlanCardExtras
          environmentId={props.environmentId}
          threadId={plan.threadId}
          planId={plan.planId}
        />
      </>
`,
  ),
  anchored(
    "question-phone-label-import",
    PHONE_ASKED,
    PHONE_ASKED_IMPORT,
    `${PHONE_ASKED_IMPORT}import { OptionLabel } from "../../fork/compose";\n`,
  ),
  anchored(
    "question-phone-label",
    PHONE_ASKED,
    "                            {option.label}\n",
    "                            <OptionLabel label={option.label} />\n",
  ),
];

const phone = [
  anchored(
    "plan-phone-mode",
    PHONE_STATE,
    "  // Plan mode is not offered to users; every send runs in build mode.\n  const interactionMode = selectedThread ? DEFAULT_PROVIDER_INTERACTION_MODE : null;",
    "  const interactionMode = selectedThread?.interactionMode ?? null;",
  ),
  // A message without a mode takes the mode its thread has when it is delivered.
  anchored(
    "plan-phone-send",
    PHONE_STATE,
    `      runtimeMode: draft.runtimeMode ?? thread.runtimeMode,\n      ${PINNED}`,
    "      runtimeMode: draft.runtimeMode ?? thread.runtimeMode,\n",
  ),
  anchored(
    "plan-phone-command",
    PHONE_STATE,
    `      runtimeMode: thread.runtimeMode,\n      ${PINNED}`,
    "      runtimeMode: thread.runtimeMode,\n",
  ),
  // Plan stays on for an agent that cannot plan; the server says so, and nothing is built unasked.
  anchored(
    "plan-phone-never-dropped",
    OUTBOX,
    /interactionMode: resolveProviderInteractionMode\(\n\s*provider,\n\s*(message\.interactionMode \?\? thread\.interactionMode),\n\s*\),/,
    "interactionMode: $1,",
  ),
  anchored(
    "plan-phone-never-dropped-function",
    OUTBOX,
    /^\/\/ Providers without a Build\/Plan toggle[^\n]*\nfunction resolveProviderInteractionMode\([\s\S]*?^\}\n\n/m,
    "",
  ),
  anchored("plan-phone-never-dropped-import", OUTBOX, "  DEFAULT_PROVIDER_INTERACTION_MODE,\n", ""),
  anchored("plan-phone-mode-import", PHONE_STATE, "  DEFAULT_PROVIDER_INTERACTION_MODE,\n", ""),
  anchored(
    "plan-phone-new-task",
    PHONE_TASK,
    `      ${PINNED}      creation: {`,
    "      interactionMode: draft.interactionMode ?? DEFAULT_PROVIDER_INTERACTION_MODE,\n      creation: {",
  ),
  anchored(
    "plan-phone-import",
    PHONE_COMPOSER,
    PHONE_IMPORT,
    `import { ComposerLeadingExtras, ComposerTopExtras, useComposerHint } from "../../fork/compose";\n${PHONE_IMPORT}`,
  ),
  anchored(
    "plan-phone-hint",
    PHONE_COMPOSER,
    "  const editorPlaceholder = offeredPromptSuggestion ?? props.placeholder;\n",
    `  const composerHint = useComposerHint(props.selectedThread, props.isDraft ? composerDraftKey : null);
  const editorPlaceholder = offeredPromptSuggestion ?? composerHint ?? props.placeholder;
`,
  ),
  anchored(
    "plan-phone-button",
    PHONE_COMPOSER,
    "                onPickFiles={props.onPickDraftFiles}\n              />\n",
    `                onPickFiles={props.onPickDraftFiles}
              />
              <ComposerLeadingExtras
                thread={props.selectedThread}
                draftKey={props.isDraft ? composerDraftKey : null}
                isLarge={usesLargeControls}
              />
`,
  ),
  anchored(
    "plan-phone-bar",
    PHONE_COMPOSER,
    "        {props.draftControls}\n",
    "        {props.draftControls}\n        {props.isDraft ? null : <ComposerTopExtras thread={props.selectedThread} />}\n",
  ),
];

export const edits = [
  ...settings,
  ...server,
  ...mac,
  ...macReading,
  ...macSidebar,
  ...phone,
  ...phoneReading,
];
