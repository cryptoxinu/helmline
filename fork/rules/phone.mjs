// The phone app without upstream's company account: nothing that only its owner could sign.
import { anchored } from "./identity-edits.mjs";

const CONFIG = "apps/mobile/app.config.ts";
const TAB_BAR = "apps/mobile/modules/t3-native-controls/ios/T3SidebarTabBarView.swift";

// The bar is drawn by iOS and holds its own names and pictures. Ours says what each tab is.
const tabBar = [
  anchored("tab-home-icon", TAB_BAR, `"threads": "text.bubble"`, `"threads": "house"`),
  anchored("tab-home-chosen", TAB_BAR, `"text.bubble.fill"`, `"house.fill"`),
  anchored("tab-accounts-icon", TAB_BAR, `"chart.bar.xaxis"`, `"gauge.medium"`),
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
    "gt`Send a message to decline and redirect the agent`",
    "insteadOfApproval(gt`Send a message to decline and redirect the agent`)",
  ),
  anchored(
    "approval-feedback",
    THREAD,
    "gt`Send feedback to decline this request`",
    "insteadOfApproval(gt`Send feedback to decline this request`)",
  ),
  anchored(
    "approval-hint-import",
    THREAD,
    THREAD_IMPORT,
    `${THREAD_IMPORT}import { insteadOfApproval } from "../../fork/adapters/approvalHint";\n`,
  ),
];

// Upstream says that Steer interrupts. It does not, and nobody would press it in the middle of good work.
const COMPOSER = "apps/mobile/src/features/threads/ThreadComposer.tsx";
const COMPOSER_IMPORT = 'import { perfProbe } from "../development/perf-probe-hooks";\n';
const steer = [
  anchored(
    "steer-hint",
    COMPOSER,
    "subtitle: m(FOLLOW_UP_ACTION_SUBTITLE[action]),",
    "subtitle: steerInWords(m(FOLLOW_UP_ACTION_SUBTITLE[action])),",
  ),
  anchored(
    "steer-hint-import",
    COMPOSER,
    COMPOSER_IMPORT,
    `${COMPOSER_IMPORT}import { steerInWords } from "../../fork/adapters/steerHint";\n`,
  ),
];

// The button says Steer while a turn starts, and upstream made it Queue without a word.
const steerAtStart = anchored(
  "steer-while-starting",
  "apps/mobile/src/state/use-thread-composer-state.ts",
  `    const followUpDispatchMode = setupRunning
      ? "queue"
      : followUpAction === "auto"
        ? null
        : followUpAction;
`,
  `    const followUpDispatchMode =
      setupRunning && followUpAction !== "steer"
        ? "queue"
        : followUpAction === "auto"
          ? null
          : followUpAction;
`,
);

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

const home = anchored(
  "home-is-ours",
  "apps/mobile/src/features/home/HomeRouteScreen.tsx",
  'import { HomeScreen } from "./HomeScreen";\n',
  'import { HomeScreen } from "../../fork/compose";\n',
);

export const edits = (n) => [
  macSettings,
  alerts,
  home,
  // Three buttons beside a thread's name leave room for one word of it.
  anchored(
    "thread-terminal-in-menu",
    "apps/mobile/src/features/threads/ThreadHeader.tsx",
    "const menus = [threadMenu, terminalMenu].filter((menu): menu is AppBarMenu => menu != null);",
    `const menus: AppBarMenu[] =
    threadMenu && terminalMenu
      ? [
          {
            ...threadMenu,
            items: [
              ...threadMenu.items,
              { id: "terminal", title: terminalMenu.title, icon: "terminal", items: terminalMenu.items },
            ],
          },
        ]
      : [threadMenu, terminalMenu].filter((menu): menu is AppBarMenu => menu != null);`,
  ),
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
  ...steer,
  steerAtStart,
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
