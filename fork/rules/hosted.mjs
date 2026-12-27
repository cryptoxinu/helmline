// What only upstream's website or team could answer: links through its hosted app, and feedback. We
// have neither, so these ways in go, or lead to a page of ours.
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

export const edits = (n) => [...pairing, ...promptLinks, ...feedback, ...pages(n)];
