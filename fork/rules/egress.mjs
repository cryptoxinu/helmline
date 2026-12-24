// Where data would leave for upstream or for a company we did not choose. These rules make
// the shipped defaults silent and empty.
const critical = (id, file, before, after, sites = 1) => ({
  kind: "critical",
  id,
  file,
  before,
  after,
  sites,
});

/** For keys: the pattern says what is removed, so that upstream's value is not repeated here. */
const pattern = (id, file, find, to) => ({ kind: "anchored", id, file, find, to, sites: 1 });

const analytics = (n) => {
  const file = "apps/server/src/telemetry/AnalyticsService.ts";
  return [
    {
      kind: "anyOf",
      id: "telemetry-off",
      options: [
        critical(
          "boolean",
          file,
          "const enabledByDefault = !isCiEnvironment(hostEnvironment);",
          "const enabledByDefault = false;",
        ),
        critical(
          "tiers",
          "packages/contracts/src/settings.ts",
          `DEFAULT_TELEMETRY_TIER: TelemetryTier = "minimal"`,
          `DEFAULT_TELEMETRY_TIER: TelemetryTier = "off"`,
        ),
      ],
    },
    // The switch above was the only user of this import.
    pattern("telemetry-import", file, "import { isCiEnvironment, ", "import { "),
    pattern("telemetry-key", file, /Config\.withDefault\("phc_\w+"\)/, `Config.withDefault("")`),
    critical(
      "telemetry-host",
      file,
      `Config.withDefault("https://ingest.t3.codes")`,
      `Config.withDefault("https://ingest.${n.domain}")`,
    ),
  ];
};

const phone = (n) => {
  const file = "apps/mobile/app.config.ts";
  return [
    critical(
      "phone-updates-off",
      file,
      `enabled: repoEnv.T3CODE_MOBILE_UPDATES_ENABLED !== "0"`,
      `enabled: repoEnv.T3CODE_MOBILE_UPDATES_ENABLED === "1"`,
    ),
    pattern("phone-updates-url", file, /"https:\/\/u\.expo\.dev\/[\w-]+"/, `"${n.updatesUrl}"`),
    critical(
      "phone-traces",
      file,
      `repoEnv.EXPO_PUBLIC_OTLP_TRACES_URL ?? "https://api.axiom.co/v1/traces"`,
      `repoEnv.EXPO_PUBLIC_OTLP_TRACES_URL ?? null`,
    ),
    critical("phone-owner", file, `owner: "pingdotgg"`, `owner: "${n.owner}"`),
    pattern(
      "nitro-sign-in-key",
      "apps/mobile-nitro/src/cloud/config.ts",
      /CLERK_PUBLISHABLE_KEY = "pk_live_\w+"/,
      `CLERK_PUBLISHABLE_KEY = ""`,
    ),
  ];
};

const exampleEnvironment = () => {
  const file = ".env.example";
  const empty = (id, name) => pattern(id, file, new RegExp(`^(# )?${name}=.+$`, "m"), `$1${name}=`);
  return [
    empty("env-sign-in-key", "T3CODE_CLERK_PUBLISHABLE_KEY"),
    empty("env-sign-in-template", "T3CODE_CLERK_JWT_TEMPLATE"),
    empty("env-sign-in-client", "T3CODE_CLERK_CLI_OAUTH_CLIENT_ID"),
    empty("env-relay", "T3CODE_RELAY_URL"),
    empty("env-traces", "T3CODE_MOBILE_OTLP_TRACES_URL"),
    empty("env-traces-token", "T3CODE_MOBILE_OTLP_TRACES_TOKEN"),
  ];
};

const lookups = (n) => {
  const [owner, repo] = n.repo.split("/");
  return [
    // The list of models is read from this repository, which the workflow "Models" keeps current.
    critical(
      "model-list-ours",
      "apps/server/src/provider/ModelManifest.ts",
      "https://raw.githubusercontent.com/pingdotgg/t3code/main/apps/server/src/provider/model-manifest.json",
      `https://raw.githubusercontent.com/${n.repo}/main/fork/models/models.json`,
    ),
    critical(
      "update-feed",
      "apps/desktop/src/updates/DesktopUpdates.ts",
      `feed.owner === "pingdotgg" && feed.repo === "t3code"`,
      `feed.owner === "${owner}" && feed.repo === "${repo}"`,
    ),
  ];
};

/** A new worktree must never read the person's own threads. */
const development = () => [
  critical(
    "no-seeding",
    "scripts/dev-runner.ts",
    "seed: input.seed !== false,",
    "seed: input.seed === true,",
  ),
  critical(
    "no-seeding-text",
    "scripts/dev-runner.ts",
    "On by default; --no-seed or T3CODE_DEV_SEED=0 skips it.",
    "Off by default; --seed or T3CODE_DEV_SEED=1 turns it on.",
  ),
];

export const edits = (n) => [
  ...analytics(n),
  ...phone(n),
  ...exampleEnvironment(),
  ...lookups(n),
  ...development(),
];
