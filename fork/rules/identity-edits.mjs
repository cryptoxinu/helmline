// The places where our name needs an edit instead of a replacement.
export const anchored = (id, file, find, to, sites = 1) => ({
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
  // There is no package of ours for `npx`.
  anchored(
    "command-npx-advice",
    "apps/server/src/cli/install.ts",
    "Keep using npx t3.",
    "Move it to a folder without them.",
  ),
  anchored(
    "tool-server-alias-shown",
    "packages/shared/src/t3McpToolPresentation.ts",
    `  "t3_code",\n`,
    `  "${n.cli}_alias",\n`,
  ),
  anchored(
    "branch-prefix",
    "packages/shared/src/git.ts",
    `WORKTREE_BRANCH_PREFIX = "t3"`,
    `WORKTREE_BRANCH_PREFIX = "${n.cli}"`,
  ),
  anchored(
    "branch-prefix-setting",
    "packages/contracts/src/settings.ts",
    /(branchNamePrefix: [^\n]*Effect\.succeed\()"t3"/,
    `$1"${n.cli}"`,
  ),
  anchored("command-manifest", INVOCATION, "Schema.Struct({ t3: ", `Schema.Struct({ ${n.cli}: `),
  anchored("command-manifest-bin", INVOCATION, "manifest.bin.t3", `manifest.bin.${n.cli}`),
  anchored(
    "command-name",
    "apps/server/src/binCli.ts",
    /(commandPath: \[|Command\.make\()"t3"/,
    `$1"${n.cli}"`,
    3,
  ),
  anchored(
    "command-list",
    "apps/server/src/feedback/FeedbackReport.ts",
    `  "t3",\n  "t3 help",`,
    `  "${n.cli}",\n  "${n.cli} help",`,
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
  // Our own screens are in English only.
  anchored(
    "copy-lint-ours",
    "vite.config.ts",
    `    "apps/mobile/src/features/development/**",\n`,
    `    "apps/mobile/src/features/development/**",\n    "**/src/fork/**",\n`,
  ),
  // Its tests run under Node's own runner.
  anchored(
    "tool-tests",
    "vite.config.ts",
    `const TEST_EXCLUDE = [\n`,
    `const TEST_EXCLUDE = [\n  "**/fork/tool/**",\n`,
  ),
];

/** The release goes by the plain name; development and nightly builds keep their label. */
const plainName = [
  anchored(
    "plain-name-desktop",
    "apps/desktop/src/app/DesktopEnvironment.ts",
    "displayName: `${APP_BASE_NAME} (${stageLabel})`,",
    'displayName: stageLabel === "Beta" ? APP_BASE_NAME : `${APP_BASE_NAME} (${stageLabel})`,',
  ),
  anchored(
    "plain-name-web",
    "apps/web/src/branding.logic.ts",
    'if (input.stageLabel.trim().toLowerCase() === "latest") {',
    'if (["latest", "beta"].includes(input.stageLabel.trim().toLowerCase())) {',
  ),
];

export const edits = (n) => [...plainName, ...wordmarks(n), ...commandEdits(n), ...lintFits(n)];
