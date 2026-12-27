// The hooks of plan mode; see `fork/plan` in each app. Upstream's server plans, but its apps took the switch away and
// every message of theirs put the thread back to building.
import { anchored } from "./identity-edits.mjs";
import { serverEdits } from "./planServer.mjs";

const SETTINGS = "packages/contracts/src/settings.ts";
const APPLIED = "packages/shared/src/serverSettings.ts";
const APPLIED_LAYOUT =
  "    // A set layout replaces the old one whole, so `{}` restores the stock layout.\n";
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
const PHONE_STATE_IMPORT =
  'import { deriveThreadTitleSeed } from "@t3tools/client-runtime/operations";\n';
const PHONE_TASK = "apps/mobile/src/features/threads/new-task-flow-provider.tsx";
const PHONE_COMPOSER = "apps/mobile/src/features/threads/ThreadComposer.tsx";
const PHONE_IMPORT = 'import { ComposerAttachmentButton } from "./ComposerAttachmentButton";\n';

const SIDEBAR = "apps/web/src/components/sidebar/SidebarThreadRow.tsx";
const SIDEBAR_IMPORT =
  'import { ThreadHoverCard, ThreadHoverCardTrigger } from "../ThreadHoverCard";\n';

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
  // Merged into the old one, a model would keep the effort of the model before it.
  anchored(
    "plan-pair-whole",
    APPLIED,
    APPLIED_LAYOUT,
    `    ...(patch.planPlanner === undefined ? {} : { planPlanner: patch.planPlanner }),
    ...(patch.planBuilder === undefined ? {} : { planBuilder: patch.planBuilder }),
${APPLIED_LAYOUT}`,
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
    `${READ_ALOUD_IMPORT}import { ComposerTopExtras } from "../../fork/compose";\n`,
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

const phone = [
  anchored(
    "plan-phone-mode",
    PHONE_STATE,
    "  // Plan mode is not offered to users; every send runs in build mode.\n  const interactionMode = selectedThread ? DEFAULT_PROVIDER_INTERACTION_MODE : null;",
    "  const interactionMode = selectedThread?.interactionMode ?? null;",
  ),
  // A message without a mode takes the mode its thread has when it is delivered; one that was written with Plan on
  // says so, since Plan may be off by then.
  anchored(
    "plan-phone-send",
    PHONE_STATE,
    `      runtimeMode: draft.runtimeMode ?? thread.runtimeMode,\n      ${PINNED}`,
    "      runtimeMode: draft.runtimeMode ?? thread.runtimeMode,\n      ...keepsPlanning(thread.interactionMode),\n",
  ),
  anchored(
    "plan-phone-command",
    PHONE_STATE,
    `      runtimeMode: thread.runtimeMode,\n      ${PINNED}`,
    "      runtimeMode: thread.runtimeMode,\n      ...keepsPlanning(thread.interactionMode),\n",
  ),
  anchored(
    "plan-phone-keeps-import",
    PHONE_STATE,
    PHONE_STATE_IMPORT,
    `import { keepsPlanning } from "@t3tools/fork-core/plan";\n${PHONE_STATE_IMPORT}`,
  ),
  // Plan stays on for an agent that cannot plan; the server says so, and nothing is built unasked.
  anchored(
    "plan-phone-never-dropped",
    OUTBOX,
    "  return provider?.showInteractionModeToggle === false\n",
    '  return provider?.showInteractionModeToggle === false && interactionMode !== "plan"\n',
  ),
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
    `import { ComposerLeadingExtras, ComposerTopExtras } from "../../fork/compose";\n${PHONE_IMPORT}`,
  ),
  anchored(
    "plan-phone-button",
    PHONE_COMPOSER,
    "                  : {})}\n              />\n              {addingSecret ? (\n",
    `                  : {})}
              />
              <ComposerLeadingExtras
                thread={props.selectedThread}
                draftKey={props.isDraft ? composerDraftKey : null}
                isLarge={usesLargeControls}
              />
              {addingSecret ? (
`,
  ),
  anchored(
    "plan-phone-bar",
    PHONE_COMPOSER,
    "        {props.draftControls}\n",
    "        {props.draftControls}\n        {props.isDraft ? null : <ComposerTopExtras thread={props.selectedThread} />}\n",
  ),
];

export const edits = [...settings, ...serverEdits, ...mac, ...macSidebar, ...phone];
