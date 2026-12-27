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
    // Without an address of our own there is nobody to send to, whatever a variable or setting says.
    critical(
      "telemetry-needs-host",
      "apps/server/src/telemetry/AnalyticsService.ts",
      "  const resolveStatus = (configuredTier: TelemetryTier | undefined): ServerTelemetryStatus => {\n",
      `  const resolveStatus = (configuredTier: TelemetryTier | undefined): ServerTelemetryStatus => {
    if (telemetryConfig.ingestHost === "") {
      return { effectiveTier: "off", configuredTier: "off", lockedBy: "environment" };
    }
`,
    ),
    anchored("welcome-notice", welcome, /^ *<TelemetryNotice [^\n]*\n/m, ""),
    anchored("welcome-notice-code", welcome, /^function TelemetryNotice\([^]*?^\}\n\n/m, ""),
    anchored(
      "welcome-notice-imports",
      welcome,
      /^import \{ (?:PRIVACY_POLICY_URL|useTelemetryLockedOffMessage) \} from [^\n]*\n/gm,
      "",
      2,
    ),
    anchored(
      "welcome-notice-policy",
      welcome,
      "import { managedTelemetryOffMessage, useManagedPolicy }",
      "import { useManagedPolicy }",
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
    "  return null;\n",
  ),
  anchored(
    "no-npm-advice-type",
    "apps/web/src/versionSkew.ts",
    /(?<=installation\?: ServerInstallation,\n\): )string(?= \{)/,
    "string | null",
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
    "return `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&nfrp=2&url=${encodeURIComponent(`http://${url.hostname}`)}&size=${size}`;",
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
    `"https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&nfrp=2&url=http%3A%2F%2Fgithub.com&size=64"`,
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
    `"https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&nfrp=2&url=http%3A%2F%2Fexample.com&size=32"`,
    `"https://example.com/favicon.ico"`,
  ),
];

const ABOUT = "apps/mobile/src/features/settings/SettingsAboutRouteScreen.tsx";

/** The app is in no store: nobody is asked for a newer one every hour, and nobody for a rating. */
const store = () => [
  critical(
    "no-store-lookup",
    "packages/client-runtime/src/appStore.ts",
    `  const response = await fetch(
    \`https://itunes.apple.com/lookup?bundleId=\${encodeURIComponent(device.bundleId)}&hour=\${Math.floor(now / HOUR_MS)}\`,
  );
  if (!response.ok) throw new Error(\`App Store lookup failed with \${response.status}.\`);
  return appStoreUpdate(await response.json(), { ...device, now });`,
    `  return Promise.resolve(appStoreUpdate({ results: [] }, { ...device, now }));`,
  ),
  anchored(
    "no-store-lookup-sync",
    "packages/client-runtime/src/appStore.ts",
    "export async function fetchAppStoreUpdate(device: {",
    "export function fetchAppStoreUpdate(device: {",
  ),
  anchored(
    "no-store-lookup-comment",
    "packages/client-runtime/src/appStore.ts",
    "  // Apple caches each lookup URL for a day, so the hour is part of it.\n",
    "",
  ),
  anchored(
    "no-store-lookup-lint",
    "packages/client-runtime/src/appStore.ts",
    "effecttsgo/global-date, effecttsgo/global-fetch, effecttsgo/global-timers",
    "effecttsgo/global-date, effecttsgo/global-timers",
  ),
  anchored(
    "no-rating",
    "apps/mobile/src/features/app-store/reviewPrompt.ts",
    "    if (await StoreReview.isAvailableAsync()) await StoreReview.requestReview();\n",
    "",
  ),
  anchored(
    "no-rating-import",
    "apps/mobile/src/features/app-store/reviewPrompt.ts",
    'import * as StoreReview from "expo-store-review";\n',
    "",
  ),
  anchored("no-rating-row", ABOUT, /^ {6}<SettingsRow\n {8}icon="star"\n[^]*?^ {6}\/>\n/m, ""),
  anchored("no-rating-row-import", ABOUT, /^import \{ storeReviewUrl \} from [^\n]*\n/m, ""),
  anchored(
    "no-rating-row-opener",
    ABOUT,
    'import { tryOpenExternalUrl } from "../../lib/openExternalUrl";\n',
    "",
  ),
  anchored(
    "no-rating-row-platform",
    ABOUT,
    "import { openStorePage, storePlatform, storeUpdateAtom }",
    "import { openStorePage, storeUpdateAtom }",
  ),
];

export const edits = (n) => [...usageData(), ...packages(n), ...icons(), ...store()];
