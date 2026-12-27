// The phone app without upstream's company account: nothing that only its owner could sign.
import { anchored } from "./identity-edits.mjs";

const CONFIG = "apps/mobile/app.config.ts";
const TAB_BAR = "apps/mobile/modules/t3-native-controls/ios/T3SidebarTabBarView.swift";

// The bar is drawn by iOS and holds its own names. Ours says what each tab is.
const tabBar = [
  anchored(
    "tab-titles",
    TAB_BAR,
    "    didSet { itemsByTab.forEach { tab, item in item.accessibilityLabel = tabLabels[tab] } }\n",
    `    didSet {
      let ours = ["threads": "Home", "usage": "Accounts"]
      itemsByTab.forEach { tab, item in
        item.title = ours[tab] ?? tabLabels[tab]
        item.accessibilityLabel = item.title
      }
    }
`,
  ),
];

// The card that asks before an agent acts. What it wants to run matters most on it, and upstream
// shows that small and grey under the bare name of its kind.
const THREAD = "apps/mobile/src/features/threads/ThreadDetailScreen.tsx";
const THREAD_IMPORT = 'import { threadOpens } from "../../state/threadOpens";\n';
const APPROVAL = "apps/mobile/src/features/threads/PendingApprovalCard.tsx";
const approvalCard = [
  anchored(
    "approval-in-words",
    APPROVAL,
    ": (props.approval.appName ?? props.approval.requestKind)}",
    `: (props.approval.appName ??
            {
              command: "Run this command?",
              "file-read": "Read this file?",
              "file-change": "Change these files?",
              "mcp-elicitation": "Allow this?",
              permission: "Give this permission?",
            }[props.approval.requestKind])}`,
  ),
  anchored(
    "approval-what-it-runs",
    APPROVAL,
    '"font-sans text-sm leading-normal text-foreground-secondary"',
    '"font-sans text-base leading-normal text-foreground"',
  ),
  // The message box shows one line, and upstream's sentence is cut off halfway on every phone.
  // Upstream's words stay in place, because its catalog of translations is made from them.
  anchored(
    "approval-instead",
    THREAD,
    /props\.activePendingApproval\.supportsFeedback\s*\?\s*(gt`[^`]*`)\s*:\s*(gt`[^`]*`)/,
    "insteadOfApproval(props.activePendingApproval.supportsFeedback ? $1 : $2)",
  ),
  anchored(
    "approval-hint-import",
    THREAD,
    THREAD_IMPORT,
    `${THREAD_IMPORT}import { insteadOfApproval } from "../../fork/adapters/approvalHint";\n`,
  ),
];

// Upstream says that Steer interrupts. It does not, and nobody would press it in the middle of good work.
const steer = anchored(
  "steer-hint",
  "apps/mobile/src/features/threads/ThreadComposer.tsx",
  "subtitle: m(FOLLOW_UP_ACTION_SUBTITLE[action]),",
  "subtitle: steerInWords(m(FOLLOW_UP_ACTION_SUBTITLE[action])),",
);

// What is sent is what the button says. Upstream sends Steer as Queue while a turn starts, and Queue
// as a plain send while a turn takes no Steer.
const sendsWhatItSays = anchored(
  "phone-sends-what-it-says",
  "apps/mobile/src/state/use-thread-composer-state.ts",
  /running: activeThreadBusy && canSteerActiveTurn,\n([\s\S]*?)const followUpDispatchMode = setupRunning\s*\?[^;]*;\n/,
  `...turnUnderWay({
        isBusy: activeThreadBusy,
        canSteer: canSteerActiveTurn,
        isRedirect: beforeDispatch !== undefined,
      }),
$1const followUpDispatchMode = followUpMode(followUpAction, setupRunning);
`,
);

const OUTBOX = "apps/mobile/src/state/thread-outbox-model.ts";
const PAIRING = "apps/mobile/src/features/connection/ConnectionsNewRouteScreen.tsx";
const pairing = [
  // `helmline pair` prints an app link that upstream's phone app only knows from its own scanner.
  // Opened from outside it now shows the form. It fills in nothing: a link may come from anybody.
  anchored(
    "pairing-link-opens",
    "apps/mobile/src/Stack.tsx",
    'linking: "connections/new",',
    'linking: { path: "connections/new", alias: ["pair"] },',
  ),
  anchored(
    "pairing-failure-import",
    PAIRING,
    'import { leaveSettingsPage } from "../settings/settings-navigation";\n',
    'import { leaveSettingsPage } from "../settings/settings-navigation";\nimport { pairingFailure, whereToScan } from "../../fork/adapters/pairing";\n',
  ),
  anchored(
    "pairing-failure",
    PAIRING,
    "setSubmitError(outcome.error);",
    "setSubmitError(pairingFailure(outcome.error));",
  ),
  // Upstream names a page that has no code on it until one is made there. Ours has a button.
  anchored(
    "pairing-where",
    PAIRING,
    'const hint = gt`On desktop, open Sharing & access or run ${{ command: "t3 pair" }}.`;',
    'const hint = whereToScan(\n    gt`On desktop, open Sharing & access or run ${{ command: "t3 pair" }}.`,\n  );',
  ),
];

// The Mac's side of pairing is the first thing in its settings, so the search leads there.
const macSettings = anchored(
  "find-connect-phone",
  "apps/web/src/components/settings/settingsSearch.ts",
  `    title: msg("Mobile app"),
    to: "/settings/about",`,
  `    title: msg("Mobile app"),
    to: "/settings/general",`,
);

const SETTINGS = "apps/mobile/src/features/settings/SettingsRouteScreen.tsx";

// The widget plugin would say `development` before the notification plugin has its turn.
const alerts = anchored(
  "alerts-of-a-release",
  CONFIG,
  '    entitlements: {\n      "keychain-access-groups"',
  `    entitlements: {
      "aps-environment": APP_VARIANT === "development" ? "development" : "production",
      "keychain-access-groups"`,
);

// Home is T3's own: its rows, swipes, menus and list. We hand it the rows in another order, draw our
// titles between them, and add what stands above and beside the threads.
const HOME = "apps/mobile/src/features/home/HomeScreen.tsx";
const home = [
  anchored("home-order", HOME, "  useThreadList,\n", ""),
  anchored(
    "home-parts",
    HOME,
    /import \{ ThreadListFilters \} from "\.\/ThreadListFilters";\n([\s\S]*?)import \{ ThreadUndoNotice \} from "\.\/ThreadUndoNotice";\n/,
    '$1import {\n  needsYouTitle,\n  ThreadListFilters,\n  ThreadUndoNotice,\n  useThreadList,\n} from "../../fork/compose";\n',
  ),
  anchored("home-titles", HOME, "{renderRow(item)}", "{needsYouTitle(item) ?? renderRow(item)}"),
];

// How many subagents a thread has at work. T3 can show it and leaves it off.
const agentsInRow = anchored(
  "row-subagents",
  "packages/client-runtime/src/threadRowLayout.ts",
  `  bottom: ["environment:wide", "spacer", "pullRequest", "agents"],
  hidden: ["projectName", "branch:wide", "terminals", "subagents", "issues"],`,
  `  bottom: ["environment:wide", "subagents", "spacer", "pullRequest", "agents"],
  hidden: ["projectName", "branch:wide", "terminals", "issues"],`,
);

export const edits = (n) => [
  macSettings,
  alerts,
  ...home,
  agentsInRow,
  // Upstream lists notifications only for its own cloud. Ours come from the Mac itself.
  anchored(
    "settings-notifications",
    SETTINGS,
    `        accessRow(gt\`Sharing & access\`, Object.keys(savedConnectionsById).length),
      ]}`,
    `        accessRow(gt\`Sharing & access\`, Object.keys(savedConnectionsById).length),
        {
          id: "SettingsNotifications",
          icon: "bell.badge",
          label: gt\`Notifications\`,
          target: "SettingsNotifications",
        },
      ]}`,
  ),
  // The widget is filled from the threads themselves; upstream empties it when nobody is signed in
  // to its cloud, which here is always.
  anchored(
    "widget-needs-no-account",
    "apps/mobile/src/features/agent-awareness/remoteRegistration.ts",
    '    publishWidget({ kind: "signed-out" });\n',
    "",
  ),
  ...tabBar,
  ...approvalCard,
  steer,
  sendsWhatItSays,
  // A Steer that waits on the phone keeps the turn it was written for.
  anchored(
    "steer-target-stored",
    OUTBOX,
    /( +)(dispatchMode: Schema\.optional\(.*\),\n)/,
    "$1$2$1steerRunId: Schema.optional(Schema.String),\n",
  ),
  anchored(
    "steer-target-kept",
    OUTBOX,
    "  readonly dispatchMode?: ComposerDispatchMode;\n",
    "  readonly dispatchMode?: ComposerDispatchMode;\n  readonly steerRunId?: string;\n",
  ),
  anchored(
    "steer-target-sent",
    "packages/client-runtime/src/operations/commands.ts",
    '  readonly dispatchMode?: "auto" | "queue" | "steer" | "restart" | "start";\n',
    `  readonly dispatchMode?: "auto" | "queue" | "steer" | "restart" | "start";
  /** The run a steer is for. Once that is over, the message waits for a run of its own. */
  readonly steerRunId?: RunId;
`,
  ),
  ...pairing,
  // The team that signs is given at build time and never stored here.
  anchored(
    "phone-team",
    CONFIG,
    /appleTeamId: ("[A-Z0-9]{10}")/,
    `appleTeamId: repoEnv.${n.envPrefix}APPLE_TEAM_ID ?? $1`,
  ),
  // Links on a website of upstream's, and signing in to it with an Apple account.
  anchored("phone-domains", CONFIG, /^ {4}associatedDomains: \[\n[^\]]*\],\n/m, ""),
  anchored("phone-sign-in", CONFIG, "appleSignIn: !isIosPersonalTeamBuild", "appleSignIn: false"),
  anchored(
    "test-phone-domains",
    "apps/mobile/app.config.test.ts",
    /^ *expect\(config\.ios\?\.associatedDomains\)[^\n]*\n/m,
    "",
  ),
];
