// Names: ordered literal replacements over the whole tree, then the few places that need an edit.
import { MARK } from "./mark.mjs";

const re = (source) => new RegExp(source, "g");

/** What people read. */
const displayed = (n) => [
  { id: "name", find: /T3 Code/g, to: n.name, min: 4000 },
  // "T3 Tools Inc" stays in copyright lines. Elsewhere it is whoever ships the app: us.
  { id: "company-owns", find: /T3 Tools’(?!s)/g, to: `${n.name}’s`, min: 1 },
  { id: "company", find: /T3 Tools(?! Inc)/g, to: n.name, min: 3 },
  { id: "connect-name", find: /T3 Connect/g, to: `${n.name} Connect`, min: 2000 },
  { id: "file-name", find: /(?<![\w.])T3-Code(?=[-.$"*_])/g, to: n.name, min: 40 },
  // "T3 Chat" is another product, "T3 Tools" is the company in copyright and author lines.
  {
    id: "short-name",
    find: /(?<![\w$./@-])T3(?![\w./]|-Code)(?! (?:Chat|Tools)\b)/g,
    to: n.name,
    min: 900,
  },
];

/** Identifiers the system, another program or an agent sees. The longer ones go first. */
const identifiers = (n) => [
  { id: "bundle-id", find: /com\.t3tools\.t3code/g, to: n.bundleId, min: 40 },
  { id: "bundle-id-linux", find: /com\.t3tools\.T3Code/g, to: `${n.bundleId}.app`, min: 5 },
  { id: "bundle-id-nitro", find: /com\.t3tools\.nitrotrial/g, to: `${n.bundleId}.nitro`, min: 40 },
  { id: "bundle-other", find: /com\.t3tools/g, to: `${n.bundleId}.lib`, min: 20 },
  { id: "bundle-path", find: /(?<!\.)com\/t3tools/g, to: `${n.bundlePath}/lib`, min: 5 },
  { id: "commit-email", find: /t3code@users\.noreply\.github\.com/g, to: n.botEmail, min: 4 },
  { id: "environment", find: /\bT3CODE_/g, to: n.envPrefix, min: 1000 },
  // `T3_PROJECT_ROOT` and `T3_WORKTREE_*` stay: people's own `t3.json` scripts read them.
  {
    id: "environment-agent",
    find: /\bT3_(?!MCP_SERVER\b)(?=(?:ACP_)?MCP_|PI_|BOOT_SERVICE|SERVICE_LAUNCHER|SSH_AUTH)/g,
    to: n.envPrefix,
    min: 150,
  },
  { id: "home", find: /(?<!\w)\.t3(?![\w-]|\.\w|\\\.)/g, to: n.home, min: 200 },
  // Everything called `t3code` except the lint plugin and its rules: folders, schemes, services,
  // branches, storage keys, refs.
  {
    id: "code-name",
    find: /(?<!oxlint-plugin-)t3code(?!\/(?:max|namespace|no|prefer|require)-)/g,
    to: n.cli,
    min: 1500,
  },
  { id: "code-name-capital", find: /T3Code/g, to: n.name, min: 60 },
  { id: "scheme-nitro", find: /(?<![\w@/.-])t3nitro(?!\w)/g, to: `${n.cli}-nitro`, min: 15 },
  // The name of our tools in an agent's list, as in `mcp__t3-code__html_render`.
  {
    id: "tool-server",
    find: /(?<![A-Za-z0-9])t3-code(?![A-Za-z0-9]|-remote-claude)/g,
    to: n.cli,
    min: 300,
  },
  { id: "branch-metadata", find: /\bt3-merge-base/g, to: `${n.cli}-merge-base`, min: 25 },
  { id: "capture-helpers", find: /\bt3-(?=(?:kde|hyprland)-snap-shot)/g, to: `${n.cli}-`, min: 2 },
];

/** Ports, moved together so that both apps and both development servers can run at once. */
const ports = (n) => [
  { id: "port-dev-server", find: /\b13773\b/g, to: String(n.ports.devServer), min: 5 },
  { id: "port-dev-web", find: /\b5733\b/g, to: String(n.ports.devWeb), min: 10 },
  { id: "port-server", find: /\b3773\b/g, to: String(n.ports.server), min: 200 },
];

/** The command, so that ours and upstream's can be installed side by side. */
const command = (n) => [
  {
    id: "cli-reinstall",
    find: /Use (\\?`)npx t3@latest\\?` if \\?`t3\\?` is missing/g,
    to: `Reinstall $1${n.cli}$1 if it is missing`,
    min: 2,
  },
  { id: "cli-npx", find: /npx t3(?=(?:@latest)?\\?`| triage\b)/g, to: n.cli, min: 3 },
  { id: "cli-npx-tag", find: re(`(\`${n.cli})@latest(?=\\\\?\`)`), to: "$1", min: 1 },
  {
    id: "cli-text",
    find: /(?<![\w./@$-]|--filter )t3(?= (?!(?:as|in|of)\b|\S+ t3\/)(?:[a-z<[{"$-]|CLI\b)|\\?`(?!\w))/g,
    to: n.cli,
    min: 700,
  },
  {
    id: "cli-version",
    find: /(?<![\w./@-])t3@(?=[\d$<{]|nightly|preview|")/g,
    to: `${n.cli}@`,
    min: 20,
  },
  { id: "cli-windows", find: /\bt3\.(cmd|exe)\b/g, to: `${n.cli}.$1`, min: 60 },
  {
    id: "cli-choice",
    find: re(`("${n.cli}\\.(?:cmd|exe)"\\]? : \\[?)"t3"`),
    to: `$1"${n.cli}"`,
    min: 6,
  },
  { id: "cli-joined", find: /(, )"t3"(?=\))/g, to: `$1"${n.cli}"`, min: 40 },
  {
    id: "cli-path",
    find: /(?<!node_modules|\/)\/t3(?=["'`\s;,)$]|$)/gm,
    to: `/${n.cli}`,
    min: 100,
  },
  { id: "cli-lookup", find: /((?:command -v|Get-Command) )t3\b/g, to: `$1${n.cli}`, min: 2 },
];

const vendor = (n) => [
  { id: "mark", find: /M33\.4509[ ,]93V47\.56[^"]*/g, to: MARK, min: 9 },
  { id: "repository", find: /pingdotgg\/t3code/g, to: n.repo, min: 400 },
  { id: "repository-encoded", find: /pingdotgg%2Ft3code/g, to: encodeURIComponent(n.repo), min: 3 },
  // Upstream's tests use its organization for made-up repositories. The voice library is real.
  {
    id: "test-owner",
    files: ["**/*.test.ts", "**/*.test.tsx"],
    find: /\bpingdotgg\b(?!\/audio\.cpp)/g,
    to: n.owner,
    min: 100,
  },
  // The same test's installation: its home folder, its command and its manifest.
  {
    id: "test-installation",
    files: ["apps/server/src/cli/invocation.test.ts"],
    find: /(?<=data\/|resolve\("|"bin":\{"|\.\/bin\/)t3(?=["/.])/g,
    to: n.cli,
    min: 6,
  },
  { id: "domain", find: /\bt3(\\?)\.codes\b/g, to: `${n.domain.replace(".", "$1.")}`, min: 150 },
  { id: "domain-legacy", find: /\bt3tools\.com\b/g, to: n.domain, min: 8 },
  { id: "apple-team", find: /ARK85ZXQ4Z/g, to: n.appleTeam, min: 5 },
  { id: "expo-project", find: /d763fcb8-d37c-41ea-a773-b54a0ab4a454/g, to: n.expoProject, min: 2 },
];

export const literals = (n) => [
  ...vendor(n),
  ...identifiers(n),
  ...ports(n),
  ...command(n),
  ...displayed(n),
];

export const scope = {
  include: [
    "apps/",
    "packages/",
    "scripts/",
    "native/",
    "skills/",
    "docs/",
    "assets/README.md",
    "assets/prod/logo.svg",
    ".devcontainer/",
    ".vscode/",
    ".env.example",
    ".gitignore",
    "vite.config.ts",
  ],
  exclude: [
    // Other people's code and what a machine wrote from it.
    "packages/**/vendor/**",
    "packages/**/_generated/**",
    "**/Vendor/**",
    "apps/*/deps/**",
    "**/LICENSE*",
    "**/NOTICE*",
  ],
};

const anchored = (id, file, find, to, sites = 1) => ({
  kind: "anchored",
  id,
  file,
  find,
  to,
  sites,
});

const wordmarks = (n) => [
  // Upstream's logo is drawn beside the word "Code"; ours is drawn beside our whole name.
  anchored(
    "wordmark-sidebar",
    "apps/web/src/components/sidebar/SidebarChrome.tsx",
    /\{\/\* oxlint-disable-next-line [^\n]* product wordmark \*\/\}\n\s*\{"Code"\}/,
    `{"${n.name}"}`,
  ),
  anchored(
    "wordmark-page",
    "apps/web/src/components/ui/standalone-page.tsx",
    /\{\/\* oxlint-disable-next-line [^\n]* product wordmark \*\/\}\n\s*([^\n]*)>Code<\/span>/,
    `$1>${n.name}</span>`,
  ),
  anchored(
    "wordmark-phone",
    "apps/mobile/src/components/CompactBrandTitle.tsx",
    `WORDMARK_SUFFIX = "Code"`,
    `WORDMARK_SUFFIX = "${n.name}"`,
  ),
  anchored(
    "wordmark-nitro",
    "apps/mobile-nitro/Modules/T3UIKit/ios/HybridNavigationBarItems.swift",
    `string: "Code"`,
    `string: "${n.name}"`,
  ),
  anchored(
    "voice-library-text",
    "packages/audio-cpp/src/runtime.ts",
    "whose `T3 release` workflow builds",
    "whose release workflow builds",
  ),
  anchored(
    "wordmark-label",
    "apps/web/src/components/sidebar/SidebarChrome.tsx",
    `<T3Wordmark aria-label="T3"`,
    `<T3Wordmark aria-hidden`,
  ),
];

const INVOCATION = "apps/server/src/cli/invocation.ts";

const commandEdits = (n) => [
  anchored("command-manifest", INVOCATION, "Schema.Struct({ t3: ", `Schema.Struct({ ${n.cli}: `),
  anchored("command-manifest-bin", INVOCATION, "manifest.bin.t3", `manifest.bin.${n.cli}`),
  anchored(
    "command-name",
    "apps/server/src/binCli.ts",
    /(commandPath: \[|Command\.make\()"t3"/,
    `$1"${n.cli}"`,
    3,
  ),
  anchored("command-file", "apps/server/vite.config.ts", `fileName: "t3"`, `fileName: "${n.cli}"`),
  anchored(
    "command-found",
    "apps/server/src/cloud/serviceLauncherClient.ts",
    `path.basename(launcher) === "t3"`,
    `path.basename(launcher) === "${n.cli}"`,
  ),
  anchored(
    "command-update",
    "apps/server/src/cli/update.ts",
    `["t3", "update"]`,
    `["${n.cli}", "update"]`,
  ),
  anchored(
    "command-on-path",
    INVOCATION,
    `resolveCommandPath("t3")`,
    `resolveCommandPath("${n.cli}")`,
  ),
  anchored(
    "command-spec",
    INVOCATION,
    `channel === undefined ? "t3"`,
    `channel === undefined ? "${n.cli}"`,
  ),
  anchored(
    "command-pair",
    "apps/server/src/cli/pair.ts",
    "`npx t3@${target.descriptor.serverVersion} pair${baseDirArgs}`",
    `\`${n.cli} pair\${baseDirArgs}\``,
  ),
];

const lintFits = (n) => [
  // The copy lint exempts upstream's names by their text; ours replace them there.
  anchored(
    "copy-lint-names",
    "oxlint-plugin-t3code/rules/no-untranslated-copy.ts",
    `"T3 Code",\n  "T3 Connect",`,
    `"${n.name}",\n  "${n.name} Connect",`,
  ),
  // With our longer name these lines wrap, so the exemption moves to the line that needs it.
  anchored(
    "widget-fallback",
    "apps/mobile/src/widgets/SubscriptionUsage.android.tsx",
    /(\/\/ oxlint-disable-next-line [^\n]*)\n\s*(\{ name: "\w+",) (detail: )/g,
    "$2\n$1\n$3",
    2,
  ),
  // Shortening the text instead would lose its translations.
  anchored(
    "guest-links-length",
    "apps/web/src/components/settings/LabsSettingsPanel.tsx",
    /description=\{(?=\s*<T>\s*Share a thread with a guest who)/,
    "// oxlint-disable-next-line t3code/max-settings-description-length -- our name is longer\ndescription={",
  ),
  // The fork tool is plain Node without Effect, like the launcher that upstream exempts.
  anchored(
    "tool-imports",
    "vite.config.ts",
    `files: ["scripts/npm-launcher/**"],`,
    `files: ["scripts/npm-launcher/**", "fork/tool/**"],`,
  ),
];

export const edits = (n) => [...wordmarks(n), ...commandEdits(n), ...lintFits(n)];
