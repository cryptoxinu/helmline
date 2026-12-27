// What only upstream's website or team could answer: links through its hosted app, feedback, and an
// installer. We have none of them, so these ways in go, or lead to a page of ours.
import { anchored } from "./identity-edits.mjs";

const PAIRING = "packages/client-runtime/src/environmentAccess";
const PROMPT_LINK = "apps/web/src/components/promptLinks/copyPromptLink";
const FEED = "apps/mobile/src/features/threads/ThreadFeed.tsx";

/** Our stand-in for upstream's domain ends in `.invalid`, which no network ever resolves. */
const NOBODY = `.endsWith(".invalid")`;

const pairing = [
  // Over HTTPS, as with Tailscale, the code led to the hosted app. The computer serves the same page itself.
  anchored(
    "pair-without-website",
    `${PAIRING}.ts`,
    `  if (new URL(endpointUrl).protocol !== "https:") {`,
    `  if (new URL(endpointUrl).protocol !== "https:" || hostedAppUrl${NOBODY}) {`,
  ),
  anchored(
    "test-pair-without-website",
    `${PAIRING}.test.ts`,
    /"https:\/\/app\.[\w.]+\/pair\?host=[^"]*#token=CODE"/,
    `"https://host.t3.example/pair#token=CODE"`,
  ),
];

/** "Copy prompt link" copied an address that opens nothing. */
const promptLinks = [
  anchored(
    "no-prompt-link",
    `${PROMPT_LINK}.ts`,
    "  if (trimmed.length > PROMPT_LINK_MAX_PROMPT_LENGTH) return null;",
    `  if (configuredHostedAppUrl()${NOBODY}) return null;
  if (trimmed.length > PROMPT_LINK_MAX_PROMPT_LENGTH) return null;`,
  ),
  anchored(
    "test-prompt-link",
    `${PROMPT_LINK}.test.ts`,
    `import { describe, expect, it } from "vite-plus/test";\n`,
    `import { describe, expect, it, vi } from "vite-plus/test";\n`,
  ),
  anchored(
    "test-prompt-link-address",
    `${PROMPT_LINK}.test.ts`,
    `describe("composerPromptLink", () => {`,
    `vi.stubEnv("VITE_HOSTED_APP_URL", "https://app.example.com");

describe("composerPromptLink", () => {`,
  ),
  anchored(
    "no-prompt-link-phone-import",
    FEED,
    `import { copyPromptLink } from "../prompt-links/prompt-link-actions";\n`,
    `import { copyPromptLink } from "../prompt-links/prompt-link-actions";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";\n`,
  ),
  anchored(
    "no-prompt-link-phone",
    FEED,
    "    linkText.length > PROMPT_LINK_MAX_PROMPT_LENGTH ||\n",
    `    DEFAULT_HOSTED_APP_URL${NOBODY} ||\n    linkText.length > PROMPT_LINK_MAX_PROMPT_LENGTH ||\n`,
  ),
];

const THREAD_LINKS = "packages/shared/src/threadLinks";
const PASTE = "apps/mobile/modules/t3-composer-editor";

const appThreads = (n) => `${n.cli}://threads/`;

/** A copied thread led to the hosted app. The apps open their own links; the old ones are still read. */
const threadLinkFormat = (n) => [
  anchored(
    "thread-link-prefix",
    `${THREAD_LINKS}.ts`,
    "const HOSTED_PREFIX = `${DEFAULT_HOSTED_APP_URL}/threads/`;\n",
    `const APP_PREFIX = "${appThreads(n)}";
const HOSTED_PREFIXES = [APP_PREFIX, \`\${DEFAULT_HOSTED_APP_URL}/threads/\`];
const hostedPrefixOf = (href: string) => HOSTED_PREFIXES.find((prefix) => href.startsWith(prefix));\n`,
  ),
  anchored(
    "thread-link-pattern",
    `${THREAD_LINKS}.ts`,
    /`\$\{HOSTED_PREFIX(\.replace\([^\n]*?"\\\\\$&"\))\}/,
    '`(?:${HOSTED_PREFIXES.map((prefix) => prefix$1).join("|")})',
  ),
  anchored(
    "thread-link-copied",
    `${THREAD_LINKS}.ts`,
    "  const path = `/threads/${hostedSegment(ref.environmentId)}/${hostedSegment(ref.threadId)}`;\n  return new URL(path, origin).toString();",
    `  const path = \`\${hostedSegment(ref.environmentId)}/\${hostedSegment(ref.threadId)}\`;
  if (origin${NOBODY}) return APP_PREFIX + path;
  return new URL(\`/threads/\${path}\`, origin).toString();`,
  ),
  anchored(
    "thread-link-read",
    `${THREAD_LINKS}.ts`,
    `  if (href.startsWith(HOSTED_PREFIX)) {
    return parseHostedThreadLinkPath(href.slice(HOSTED_PREFIX.length));`,
    `  const hostedPrefix = hostedPrefixOf(href);
  if (hostedPrefix !== undefined) {
    return parseHostedThreadLinkPath(href.slice(hostedPrefix.length));`,
  ),
  anchored(
    "thread-link-found",
    `${THREAD_LINKS}.ts`,
    "  return markdown.includes(`${THREAD_LINK_PROTOCOL}://v`) || markdown.includes(HOSTED_PREFIX);",
    `  return [\`\${THREAD_LINK_PROTOCOL}://v\`, ...HOSTED_PREFIXES].some((prefix) =>
    markdown.includes(prefix),
  );`,
  ),
  anchored(
    "thread-link-in-text",
    `${THREAD_LINKS}.ts`,
    "if (decoded.startsWith(HOSTED_PREFIX)) return decoded;",
    "if (hostedPrefixOf(decoded) !== undefined) return decoded;",
  ),
];

/** Whatever shows, pastes or hands out such a link. */
const threadLinks = (n) => {
  const ours = appThreads(n);
  const pastedOnPhone = (id, file) =>
    anchored(
      id,
      `${PASTE}/${file}`,
      /(?=text\.contains\("https:\/\/app\.[\w.]+\/threads\/"\))/,
      `text.contains("${ours}") || `,
    );
  return [
    anchored(
      "thread-link-shown",
      "packages/shared/src/markdownHast.ts",
      "      THREAD_LINK_PROTOCOL,\n      // Scheme only",
      `      THREAD_LINK_PROTOCOL,\n      "${n.cli}",\n      // Scheme only`,
    ),
    pastedOnPhone("thread-link-pasted-ios", "ios/T3ComposerEditorModule.swift"),
    pastedOnPhone(
      "thread-link-pasted-android",
      "android/src/main/java/expo/modules/t3composereditor/T3ComposerEditorModule.kt",
    ),
    // Another program's agent gets the address it called, whose web page shows the thread.
    anchored(
      "thread-link-outside",
      "apps/server/src/auth/McpOAuth.ts",
      "      connectAllowed ? hostedAppUrl : requestUrls(request).issuer;",
      `      connectAllowed && !hostedAppUrl${NOBODY} ? hostedAppUrl : requestUrls(request).issuer;`,
    ),
    ...[
      [
        `${THREAD_LINKS}.test.ts`,
        /"https:\/\/app\.[\w.]+\/threads\/(?=env%2E1\/|local\/task%253A1")/,
        2,
      ],
      [
        "packages/client-runtime/src/threadReference.test.ts",
        /"https:\/\/app\.[\w.]+\/threads\//,
        1,
      ],
      [
        "apps/web/src/hooks/useCopyToClipboard.test.ts",
        /(?<=value: )"https:\/\/app\.[\w.]+\/threads\//,
        4,
      ],
    ].map(([file, find, sites]) =>
      anchored(`test-thread-link ${file}`, file, find, `"${ours}`, sites),
    ),
  ];
};

/** Reports go out with the usage data, which is never sent: no tool for agents, no setting for it. */
const feedback = [
  anchored(
    "no-feedback-tool",
    "packages/contracts/src/settings.ts",
    `Effect.succeed("on-request" as const)`,
    `Effect.succeed("off" as const)`,
  ),
  anchored(
    "no-feedback-setting",
    "apps/server/src/environment/ServerEnvironment.ts",
    "      agentFeedback: true,\n",
    "",
  ),
  anchored(
    "test-feedback-tool",
    "apps/server/src/mcp/McpHttpServer.test.ts",
    `      expect((yield* settings.getSettings).agentFeedback.mode).toBe("on-request");\n`,
    `      expect((yield* settings.getSettings).agentFeedback.mode).toBe("off");
      yield* settings.updateSettings({ agentFeedback: { mode: "on-request" } });\n`,
  ),
  // The same test the other way round: a choice that differs from what is built in, now "off".
  anchored(
    "test-feedback-choice",
    "apps/web/src/components/settings/SettingInheritance.test.ts",
    /agentFeedback: \{ mode: "off" as const \}([^]*?)"Off", true\]([^]*?)"When I ask", false\]/,
    `agentFeedback: { mode: "on-request" as const }$1"When I ask", true]$2"Off", false]`,
  ),
];

const PREFLIGHT = "apps/server/src/cloud/servicePreflight";

/** We publish no installer and no package. The Mac app is built, and sets up the command itself. */
const installers = (n) => {
  const guide = `https://github.com/${n.repo}/blob/main/docs/fork/RUNNING.md`;
  return [
    anchored(
      "install-steps",
      "apps/web/src/components/HostedEmptyState.tsx",
      `<InstallT3Commands command={command} className="mt-2" />`,
      `<div className="mt-2">
        <CommandBlock command={command} />
      </div>`,
    ),
    anchored(
      "install-steps-import",
      "apps/web/src/components/HostedEmptyState.tsx",
      `import { InstallT3Commands } from "./InstallT3Commands";\n`,
      `import { CommandBlock } from "./CommandBlock";\n`,
    ),
    // A server that cannot update itself, and that no command of ours could.
    anchored(
      "update-in-the-app",
      "apps/web/src/components/ServerUpdateAction.tsx",
      `  if (selfUpdate === "desktop-managed" && !desktopAppUpdate) {`,
      `  if (
    (selfUpdate === "desktop-managed" && !desktopAppUpdate) ||
    (selfUpdate === null && manualServerUpdateCommand(targetVersion, installation) === null)
  ) {`,
    ),
    anchored(
      "install-itself",
      "apps/server/src/cli/install.ts",
      /^ {4}const script = windows\n[^]*?;\n(?= {4}return yield\* new CliInstallError)/m,
      "",
    ),
    anchored(
      "install-itself-advice",
      "apps/server/src/cli/install.ts",
      /`Only the standalone t3 can install itself\.[^\n]*`/,
      `"This ${n.cli} cannot install itself. Set the command up in the desktop app: Settings, About."`,
    ),
    anchored(
      "uninstall-advice",
      "apps/server/src/cli/uninstall.ts",
      /"  This t3 runs from a Node script, [^\n]*"/,
      `"  This ${n.cli} belongs to the desktop app or to a checkout. Remove the command in the app (Settings, About), or delete the checkout."`,
    ),
    anchored(
      "service-advice",
      `${PREFLIGHT}.ts`,
      /`On the server machine, install this exact CLI: [^]*?whichever CLI runs it\."/,
      `\`Update ${n.name} on the server machine: ${guide}\`,
        \`Check that \\\`${n.cli} --version\\\` prints \${version} and that \\\`which -a ${n.cli}\\\` lists no older ${n.cli} first, then run \\\`${n.cli} service install\\\`.\``,
    ),
    anchored(
      "test-service-advice",
      `${PREFLIGHT}.test.ts`,
      /^ {2}expect\(reason\)\.toContain\("curl [^]*?t3 service install"\);\n/m,
      `  expect(reason).toContain("${guide}");
  expect(reason).toContain("\`${n.cli} service install\`");\n`,
    ),
    anchored(
      "ssh-advice",
      "packages/ssh/src/tunnel.ts",
      /(?<=Could not download t3 %s from %s\. )If this host[^\n]*?mirror\)\.(\\\\n' "\$T3_ARCHIVE_VERSION" "\$T3_RELEASE_BASE_URL_SHOWN") "\$T3_ARCHIVE_VERSION" "\$T3_ARCHIVE_VERSION"/,
      `Open the ${n.name} app of this version on that computer once: it sets up the ${n.cli} command. ${guide}$1`,
    ),
    anchored(
      "guide-command",
      "docs/user/cli.md",
      /^See \[Install[^\n]*$/m,
      "The Mac app sets the command up. See [Running Helmline](../fork/RUNNING.md).",
    ),
    anchored(
      "reinstall-after-failure",
      "apps/desktop/src/app/DesktopStartupRecovery.ts",
      /(?<=const RELEASES_URL = )"[^"]*"/,
      `"${guide}#build-the-mac-app"`,
    ),
  ];
};

const pages = (n) => {
  const page = `https://github.com/${n.repo}`;
  return [
    anchored(
      "legal-pages-phone",
      "apps/mobile/src/features/settings/lib/legal-document-url.ts",
      /^const DEFAULT_MARKETING_SITE_URL[^]*?^export const LEGAL_URL = [^\n]*\n/m,
      `const PRIVACY_POLICY_URL = "${page}/blob/main/docs/fork/PRIVACY.md";
const SECURITY_POLICY_URL = "${page}/security";
const TERMS_OF_SERVICE_URL = "${page}/blob/main/LICENSE";
export const LEGAL_URL = TERMS_OF_SERVICE_URL;
`,
    ),
    // Written into the README of a project that the app creates.
    anchored(
      "created-in",
      "apps/server/src/project/ManagedProjectFolders.ts",
      /(?<=Created in )\[[^\]]+\]\([^)]+\)/,
      `[${n.name}](${page})`,
    ),
  ];
};

/** The translations of what the installer's steps said. */
export const drops = [`"Then"`, "Skip the install if you already have "];

export const edits = (n) => [
  ...pairing,
  ...promptLinks,
  ...threadLinkFormat(n),
  ...threadLinks(n),
  ...feedback,
  ...installers(n),
  ...pages(n),
];
