// What the app may tell or ask other people's servers. `egress.mjs` empties upstream's keys and
// addresses; these rules take out the code paths. docs/fork/PRIVACY.md is the list for people.
import { anchored } from "./identity-edits.mjs";

const critical = (id, file, before, after, sites = 1) => ({
  kind: "critical",
  id,
  file,
  before,
  after,
  sites,
});

const usageData = () => {
  const welcome = "apps/web/src/components/onboarding/WelcomePage.tsx";
  return [
    // Without a key of our own there is nobody to send to, whatever a variable or setting says.
    critical(
      "telemetry-needs-key",
      "apps/server/src/telemetry/AnalyticsService.ts",
      "const enabledAtStartup = Option.getOrElse(telemetryConfig.enabled, () => enabledByDefault);",
      `const enabledAtStartup =
    telemetryConfig.ingestKey !== "" &&
    Option.getOrElse(telemetryConfig.enabled, () => enabledByDefault);`,
    ),
    anchored("welcome-notice", welcome, /^ *<TelemetryNotice [^\n]*\n/m, ""),
    anchored("welcome-notice-code", welcome, /^function TelemetryNotice\([^]*?^\}\n\n/m, ""),
    anchored(
      "welcome-notice-imports",
      welcome,
      /^(?:import \{ PRIVACY_POLICY_URL \} from [^\n]*| {2}managedTelemetryOffMessage,)\n/gm,
      "",
      2,
    ),
    anchored(
      "settings-notice",
      "apps/web/src/components/settings/SettingsPanels.tsx",
      /description=\{\s*telemetryOff === undefined\s*\? gt`How we handle[^\n]*\n[^\n]*\n\s*\}/,
      "description={telemetryOff}",
    ),
  ];
};

/** The translations of the sentences that `usageData` takes out. */
export const drops = [
  "collects pseudonymous product usage data to improve",
  `["See the"," ",{"t":"a","i":1,"c":"privacy policy"}`,
  "How we handle your data, including",
  "How we handle your data. ",
];

/** We publish on GitHub only. A package with our name on npm would be somebody else's. */
const packages = (n) => [
  critical(
    "no-npm-lookup",
    "apps/server/src/cloud/npmRelease.ts",
    "export const layer = Layer.effect(NpmRelease, make()).pipe(Layer.provide(ProcessRunner.layer));",
    `const notOnNpm = Effect.fail(new ServerNpmReleaseError({ reason: "${n.name} is not on npm." }));
export const layer = Layer.succeed(NpmRelease, NpmRelease.of({ get: Effect.fn("NpmRelease.get")(() => notOnNpm) }));`,
  ),
  anchored(
    "no-npm-advice",
    "apps/web/src/versionSkew.ts",
    /^ {2}const runner =\n[^]*?^ {2}return `\$\{runner\} t3@\$\{targetVersion\}`;\n/m,
    `  return \`curl -fsSL https://t3.codes/install.sh | T3CODE_VERSION=\${targetVersion} sh\`;\n`,
  ),
  anchored(
    "no-npm-advice-global",
    "apps/web/src/versionSkew.ts",
    /^ {2}if \(installation\?\.kind === "npm-global"\) \{\n[^\n]*\n {2}\}\n/m,
    "",
  ),
];

const FAVICON_TEST = "packages/shared/src/favicon.test.ts";

/** A link's icon comes from the site itself, not from a service that learns every site. */
const icons = () => [
  critical(
    "link-icon",
    "packages/shared/src/favicon.ts",
    "return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(url.hostname)}&sz=${size}`;",
    `return new URL("/favicon.ico", url.origin).href;`,
  ),
  anchored(
    "link-icon-size",
    "packages/shared/src/favicon.ts",
    "faviconUrlForOrigin(rawUrl: string | null | undefined, size = 32)",
    "faviconUrlForOrigin(rawUrl: string | null | undefined, _size = 32)",
  ),
  anchored(
    "link-icon-test",
    FAVICON_TEST,
    `"https://www.google.com/s2/favicons?domain=github.com&sz=64"`,
    `"https://github.com:8443/favicon.ico"`,
  ),
  anchored(
    "link-icon-test-name",
    FAVICON_TEST,
    "sends only the public hostname and requested size, never the port",
    "asks the site itself, without the page's path",
  ),
  anchored(
    "link-icon-page-test",
    "apps/web/src/components/ChatMarkdown.browser.test.tsx",
    `"https://www.google.com/s2/favicons?domain=example.com&sz=32"`,
    `"https://example.com/favicon.ico"`,
  ),
];

export const edits = (n) => [...usageData(), ...packages(n), ...icons()];
