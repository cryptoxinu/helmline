// Names: ordered literal replacements over the whole tree. `identity-edits.mjs` has the few places
// where a replacement is not enough.
import { links } from "./links.mjs";
import { MARK } from "./mark.mjs";

const re = (source) => new RegExp(source, "g");

/** What people read. */
const displayed = (n) => [
  // The release is just the name; `plain-name` in identity-edits.mjs does the same at run time.
  { id: "name-release", find: /T3 Code \(Beta\)/g, to: n.name, min: 6 },
  { id: "name", find: /T3 Code/g, to: n.name, min: 4000 },
  { id: "name-in-url", find: /T3(?:\+|%20)Code/g, to: encodeURIComponent(n.name), min: 3 },
  // Codex writes the first letter of a tool server's name as a capital.
  { id: "name-of-server", find: /\bT3-code(?=\.)/g, to: n.name, min: 4 },
  // "T3 Tools Inc" stays in copyright lines. Elsewhere it is whoever ships the app: us.
  { id: "company-owns", find: /T3 Tools’(?!s)/g, to: `${n.name}’s`, min: 1 },
  { id: "company", find: /T3 Tools(?! Inc)/g, to: n.name, min: 3 },
  { id: "connect-name", find: /T3 Connect/g, to: `${n.name} Connect`, min: 2000 },
  { id: "file-name", find: /(?<![\w.])T3-Code(?=[-.$"*_])/g, to: n.name, min: 40 },
  // "T3 Chat" is another product, "T3 Tools" is the company in copyright and author lines. `T3` is
  // also the global that people's workflow files read: `const { step } = T3;`.
  {
    id: "short-name",
    find: /(?<![\w$./@-]|\} = )T3(?![\w./]|-Code|: \{|(?<=`T3)`)(?! (?:Chat|Tools)\b)/g,
    to: n.name,
    min: 900,
  },
];

/** Identifiers the system, another program or an agent sees. The longer ones go first. */
const identifiers = (n) => [
  {
    id: "bundle-id",
    find: /com(\\?)\.t3tools\1\.t3code/g,
    to: n.bundleId.replaceAll(".", "$1."),
    min: 40,
  },
  { id: "bundle-id-linux", find: /com\.t3tools\.T3Code/g, to: `${n.bundleId}.app`, min: 5 },
  { id: "bundle-id-nitro", find: /com\.t3tools\.nitrotrial/g, to: `${n.bundleId}.nitro`, min: 40 },
  { id: "bundle-other", find: /com\.t3tools/g, to: `${n.bundleId}.lib`, min: 20 },
  { id: "bundle-path", find: /(?<!\.)com\/t3tools/g, to: `${n.bundlePath}/lib`, min: 5 },
  { id: "commit-email", find: /t3code@users\.noreply\.github\.com/g, to: n.botEmail, min: 4 },
  // In a string the name can follow `\n`, which leaves no word boundary before it.
  {
    id: "environment",
    find: /(?:(?<![A-Za-z0-9])|(?<=\\[nrt]))T3CODE_/g,
    to: n.envPrefix,
    min: 1000,
  },
  { id: "scheme-capital", find: /\bT3CODE(?=:\/\/)/g, to: n.cli.toUpperCase(), min: 1 },
  // `T3_PROJECT_ROOT` and `T3_WORKTREE_*` stay: people's own `t3.json` scripts read them.
  {
    id: "environment-agent",
    find: /\bT3_(?!MCP_SERVER\b)(?=(?:ACP_)?MCP_|PI_|BOOT_SERVICE|SERVICE_LAUNCHER|SSH_AUTH)/g,
    to: n.envPrefix,
    min: 150,
  },
  // Windows looks variables up in any case, and the tests check that with these spellings.
  {
    id: "environment-agent-lower",
    find: /(?:\b|(?<=\\[nrt]))t3_(?=boot_service|service_launcher|Acp_Mcp)/g,
    to: `${n.cli}_`,
    min: 4,
  },
  // `?.t3` and `...t3` are values in the code, not a folder.
  { id: "home", find: /(?:(?<![\w?.])|(?<=%5C))\.t3(?![\w-]|\.\w|\\\.)/g, to: n.home, min: 200 },
  // Everything called `t3code` except the lint plugin and its rules: folders, schemes, services,
  // branches, storage keys, refs.
  {
    id: "code-name",
    find: /(?<!oxlint-plugin-)t3code(?!\/(?:max|namespace|no|prefer|require)-)/g,
    to: n.cli,
    min: 1500,
  },
  { id: "code-name-capital", find: /T3[Cc]ode/g, to: n.name, min: 60 },
  { id: "scheme-nitro", find: /(?<![\w@/.-])t3nitro(?!\w)/g, to: `${n.cli}-nitro`, min: 15 },
  // The name of our tools in an agent's list, as in `mcp__t3-code__html_render`.
  {
    id: "tool-server",
    find: /(?<![A-Za-z0-9])t3-code(?![A-Za-z0-9])/g,
    to: n.cli,
    min: 300,
  },
  // The same name where a dash is not allowed, or in a pattern that takes any separator. Pi's own
  // spelling of it was a second name; ours has one spelling, so the second gets a suffix.
  {
    id: "tool-server-pattern",
    find: /t3\[[-_ ]+\]\??code(?!\[-_\]direct)/g,
    to: `${n.cli}(?:_alias)?`,
    min: 7,
  },
  { id: "tool-server-direct", find: /t3\[-_\]code(?=\[)/g, to: n.cli, min: 1 },
  {
    id: "tool-server-alias",
    find: /(?<![A-Za-z0-9])t3_code(?=__)/g,
    to: `${n.cli}_alias`,
    min: 20,
  },
  { id: "tool-server-plain", find: /(?<![A-Za-z0-9])t3_code(?!page|__)/g, to: n.cli, min: 100 },
  { id: "workflow-skill", find: /\bt3-workflows\b/g, to: `${n.cli}-workflows`, min: 4 },
  { id: "git-refs", find: /\brefs\/t3\//g, to: `refs/${n.cli}/`, min: 50 },
  { id: "branch-names", find: /(?<![\w@/.-])t3(?=[-/][0-9a-f]{8}\b)/g, to: n.cli, min: 10 },
  { id: "branch-metadata", find: /\bt3-merge-base/g, to: `${n.cli}-merge-base`, min: 25 },
  {
    id: "capture-helpers",
    find: /\bt3-(?=(?:(?:kde|hyprland|\$\{input\.backend\})-)?snap-shot)/g,
    to: `${n.cli}-`,
    min: 5,
  },
];

/** Ports, moved together so that both apps and both development servers can run at once. */
const ports = (n) => [
  { id: "port-dev-server", find: /\b13773\b/g, to: String(n.ports.devServer), min: 5 },
  { id: "port-dev-web", find: /\b5733\b/g, to: String(n.ports.devWeb), min: 10 },
  // Also inside a cookie name (`_3773_`), an encoded address (`%3A3773`) and as `03773`.
  { id: "port-server", find: /(?<=\b0?|%3A|_)3773(?=\b|_)/g, to: String(n.ports.server), min: 200 },
];

/** The command, so that ours and upstream's can be installed side by side. */
const command = (n) => [
  {
    id: "cli-reinstall",
    find: /Use (\\?`)npx t3@latest\\?` if \\?`t3\\?` is missing/g,
    to: `Reinstall $1${n.cli}$1 if it is missing`,
    min: 2,
  },
  { id: "cli-npx", find: /npx t3(?=(?:@latest)?\\?`| [a-z])/g, to: n.cli, min: 3 },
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
  { id: "cli-windows", find: /\bt3(\\?\.)(cmd|exe)\b/g, to: `${n.cli}$1$2`, min: 60 },
  {
    id: "cli-choice",
    find: re(`("${n.cli}\\.(?:cmd|exe)"\\]? : \\[?)"t3"`),
    to: `$1"${n.cli}"`,
    min: 6,
  },
  { id: "cli-joined", find: /(?<!thread\("env-\d")(, )"t3"(?=\))/g, to: `$1"${n.cli}"`, min: 40 },
  {
    id: "cli-path",
    // `/env-2/t3` is a made-up thread in a link, as in `thread("env-2", "t3")` above.
    find: /(?<!node_modules|\/|env-\d)\/t3(?=["'`\s;,)$]|\.\s|\\[n"]|$)/gm,
    to: `/${n.cli}`,
    min: 100,
  },
  // The installer prints the name between two colour codes, or after a line break.
  {
    id: "cli-printed",
    files: ["scripts/install.*", "apps/server/src/cliVersion.ts"],
    find: /(?<=%s|\\n|\[1m)t3(?=%s| up%s| install:|\\x1b)/g,
    to: n.cli,
    min: 6,
  },
  { id: "installer-agent", find: /"t3-install"/g, to: `"${n.cli}-install"`, min: 2 },
  { id: "tailscale-service", find: /\bsvc:t3\b/g, to: `svc:${n.cli}`, min: 4 },
  {
    id: "cli-lookup",
    find: /((?:command -v|Get-Command|which -a) )t3\b/g,
    to: `$1${n.cli}`,
    min: 2,
  },
];

/** Files where a bare `t3` is the command or our branch prefix, never a name in the code. */
const SHOWN = [
  "apps/*/src/i18n/translations/*.json",
  "apps/mobile/src/features/settings/components/BranchNamingSettings.tsx",
  "apps/mobile/src/features/settings/SettingsThreadRowsRouteScreen.tsx",
  "apps/mobile-nitro/src/features/settings/ServerSettingsScreen.tsx",
  "apps/web/src/components/InstallT3Commands.tsx",
  "apps/web/src/components/onboarding/WelcomePage.tsx",
  "apps/web/src/components/settings/BranchNamingSettings.tsx",
  "apps/web/src/components/settings/CliCommandSettingsRow.tsx",
  "apps/desktop/src/app/DesktopCliCommand.ts",
  "apps/server/src/cli/install.ts",
  "apps/server/src/cli/serverCommand.ts",
  "apps/server/src/cli/uninstall.ts",
  "apps/server/src/cli/update.ts",
  "apps/server/src/cloud/pinnedRuntime.ts",
  "apps/server/src/cloud/servicePreflight.ts",
  "apps/server/src/serviceLauncher.ts",
  "packages/client-runtime/src/threadRowPreviewThreads.ts",
  "packages/ssh/src/tunnel.ts",
  "scripts/install.ps1",
  "scripts/install.sh",
  "docs/user/*.md",
];

const shown = (n) => [
  {
    id: "cli-shown",
    files: SHOWN,
    find: /(?<![\w@/.$-])t3(?![\w@:=-]|\.\w|\/(?!add-search|mobile-workflows)\w)/g,
    to: n.cli,
    min: 40,
  },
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
  {
    id: "test-owner-capital",
    files: ["**/*.test.ts", "**/*.test.tsx"],
    find: /\bPing(?:DotGG|dotgg)\b/g,
    to: `${n.owner[0].toUpperCase()}${n.owner.slice(1)}`,
    min: 8,
  },
  // The installations two tests make up: a home folder, a command and a manifest.
  {
    id: "test-installation",
    files: [
      "apps/server/src/cli/invocation.test.ts",
      "apps/server/src/environment/ServerEnvironment.test.ts",
    ],
    find: /(?<=data\/|resolve\("|"bin":\{"|\.\/bin\/)t3(?=["/.])/g,
    to: n.cli,
    min: 6,
  },
  // Our phone app is on nobody's shelf: these lead to our own page.
  {
    id: "app-stores",
    find: /https:\/\/(?:apps\.apple\.com\/us\/app\/t3-code[\w-]*\/id\d+|play\.google\.com\/store\/apps\/details\?id=com\.t3tools\.t3code)/g,
    to: `https://github.com/${n.repo}`,
    min: 2,
  },
  { id: "domain", find: /\bt3(\\?)\.codes\b/g, to: `${n.domain.replace(".", "$1.")}`, min: 150 },
  { id: "domain-capital", find: /\bT3\.CODES\b/g, to: n.domain.toUpperCase(), min: 3 },
  { id: "domain-legacy", find: /\bt3tools\.com\b/g, to: n.domain, min: 8 },
  { id: "apple-team", find: /ARK85ZXQ4Z/g, to: n.appleTeam, min: 5 },
  { id: "expo-project", find: /d763fcb8-d37c-41ea-a773-b54a0ab4a454/g, to: n.expoProject, min: 2 },
];

export const literals = (n) => [
  ...links(n),
  ...vendor(n),
  ...identifiers(n),
  ...ports(n),
  ...command(n),
  ...shown(n),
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
    // One program in one line, written again from our own pages by `./fk regen --derived`.
    "apps/mobile/src/features/wrapped/wrappedWebBundle.generated.json",
  ],
};
