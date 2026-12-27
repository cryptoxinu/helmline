// Which of upstream's files we leave out or move, and the links into them that must go first.
const anchored = (id, file, find, to, sites = 1) => ({
  kind: "anchored",
  id,
  file,
  find,
  to,
  sites,
});
const lines = (...text) => `${text.join("\n")}\n`;

export const prune = [
  // Vendored reference code that nothing loads.
  ".repos/",
  // Upstream's website, services and automation.
  "apps/marketing/",
  "apps/docs/",
  "infra/",
  ".github/",
  ".macroscope/",
  ".coderabbit.config.ts",
  ".task-cache.json",
  ".vercelignore",
  "apps/web/vercel.ts",
  // Paid model runs against upstream's own issues.
  "evals/",
  // Upstream's release channels.
  "packaging/",
  "scripts/aur-release.test.ts",
  "scripts/notify-discord-release.ts",
  "scripts/notify-discord-release.test.ts",
  "scripts/release-smoke.ts",
  "scripts/sync-reference-repos.ts",
  "scripts/install.ps1",
  "scripts/install.sh",
  "scripts/install.test.ts",
  // Only the steps for that installer.
  "apps/web/src/components/InstallT3Commands.tsx",
  "scripts/npm-launcher/",
  "scripts/build-npm-launcher.ts",
  "scripts/build-npm-launcher.test.ts",
  // Screenshots of upstream's app; `pictures` below takes the links out.
  "docs/user/images/",
  // A change to a library that only `infra/` used.
  "patches/@alchemy.run__test@*.patch",
  "docs/internals/images/",
  // Instructions that an agent would load by itself, and upstream's own front matter.
  ".agents/",
  ".claude/",
  ".cursor/",
  ".vite-hooks/",
  "CLAUDE.md",
  "README.md",
  "CONTRIBUTING.md",
  "TRADEMARK.md",
  "t3.json",
];

const below = (from, to) => (file) => `${to}${file.slice(from.length)}`;

/** Kept as reading, at places no agent loads by itself. */
export const relocate = (n) => [
  { id: "upstream-instructions", from: "AGENTS.md", to: "docs/upstream/instructions.md" },
  ...["test-t3-app", "test-t3-mobile"].map((skill) => ({
    id: `upstream-${skill}`,
    from: `.agents/skills/${skill}/`,
    to: below(".agents/skills/", "docs/upstream/how-to/"),
  })),
  {
    id: "workflow-skill",
    from: "skills/t3-workflows/",
    to: below("skills/t3-workflows/", `skills/${n.cli}-workflows/`),
  },
  { id: "upstream-security", from: "SECURITY.md", to: "docs/upstream/security.md" },
  {
    id: "upstream-nitro",
    from: "apps/mobile-nitro/.agents/skills/",
    to: below("apps/mobile-nitro/.agents/skills/", "docs/upstream/how-to/"),
  },
  {
    id: "ci-changes",
    from: ".github/scripts/ci-changes.*",
    to: below(".github/scripts/", "scripts/lib/"),
  },
  {
    id: "linux-metainfo",
    from: "apps/desktop/resources/linux/com.t3tools.t3code.metainfo.xml",
    to: `apps/desktop/resources/linux/${n.bundleId}.metainfo.xml`,
  },
];

const script = (name, value) => ({
  id: `script ${name}`,
  file: "package.json",
  path: ["scripts", name],
  ...(value === undefined ? { remove: true } : { value }),
});

export const jsonSet = (n) => [
  // Installs Git hooks into the clone on every install.
  { ...script("prepare"), expect: "vp config --no-agent" },
  script("dev:marketing"),
  script("start:marketing"),
  script("build:marketing"),
  script("release:smoke"),
  script("sync:repos"),
  {
    ...script("check", "effect-tsgo vp check"),
    expect: "vp run --filter @t3tools/marketing typecheck && effect-tsgo vp check",
  },
  {
    id: "review-service",
    file: "package.json",
    path: ["devDependencies", "@coderabbitai/config"],
    remove: true,
  },
  {
    id: "command-bin",
    file: "apps/server/package.json",
    path: ["bin"],
    expect: { t3: "./dist/bin.mjs" },
    value: { [n.cli]: "./dist/bin.mjs" },
  },
  // What the Mac, its server and the phone share of ours.
  ...["web", "mobile", "server"].map((app) => ({
    id: `shared-package ${app}`,
    file: `apps/${app}/package.json`,
    path: ["dependencies", "@t3tools/fork-core"],
    value: "workspace:*",
  })),
  // What our texts cost every session; see crew.mjs. The test compares it exactly, so growth is a decision.
  ...Object.entries({
    claudeSystemAppendBytes: [6971, 7823],
    codexAdditionalContextBytes: [8762, 9394],
    mcpToolListJsonBytes: [65347, 65405],
  }).map(([key, [expect, value]]) => ({
    id: `context-budget ${key}`,
    file: "apps/server/src/provider/agentContextBudget.json",
    path: [key],
    expect,
    value,
  })),
  // Uploads to upstream's own entries in the app stores.
  { id: "store-uploads", file: "apps/mobile/eas.json", path: ["submit"], remove: true },
  // Upstream's list of every setting an administrator can lock, with ours in it.
  ...Object.entries({
    switchAccountsAtLimit: false,
    switchProvidersAtLimit: false,
    phonesToTell: {},
    canTellPhones: false,
    openToInternetUntil: null,
    internetDoor: "closed",
    planPlanner: null,
    planBuilder: null,
  }).map(([key, value]) => ({
    id: `policy ${key}`,
    file: "apps/server/src/policy/fixtures/current.json",
    path: ["settings", key],
    value: { value, locked: true },
  })),
];

const phoneCode = [
  anchored(
    "phone-lint",
    "vite.config.ts",
    `          "packages/client-runtime/src/**",
          "packages/contracts/src/**",
          "packages/shared/src/**",
        ],
        excludeFiles`,
    `          "packages/client-runtime/src/**",
          "packages/contracts/src/**",
          "packages/fork-core/src/**",
          "packages/shared/src/**",
        ],
        excludeFiles`,
  ),
];

const taskCache = [
  anchored(
    "remote-cache-import",
    "vite.config.ts",
    lines(`import { remoteCacheUrl } from "./infra/task-cache/src/remoteCache.ts";`),
    "",
  ),
  anchored(
    "remote-cache-option",
    "vite.config.ts",
    lines(
      "// Vite+ supports remote configuration before its published types include it.",
      "const cacheUrl = remoteCacheUrl(import.meta.dirname);",
      "const taskCacheConfig = {",
      "  scripts: false,",
      "  ...(cacheUrl ? { remote: { url: cacheUrl } } : {}),",
      "};",
    ),
    lines("const taskCacheConfig = { scripts: false };"),
  ),
];

const workspace = [
  anchored("alchemy-patch", "pnpm-workspace.yaml", /^ {2}"@alchemy\.run\/test@.*\n/m, ""),
  anchored("workspace-infra", "pnpm-workspace.yaml", lines("  - infra/*"), ""),
  anchored("workspace-evals", "pnpm-workspace.yaml", lines("  - evals"), ""),
];

const ciChanges = [
  anchored(
    "ci-changes-import",
    "scripts/check-changed.ts",
    `from "../.github/scripts/ci-changes.cjs"`,
    `from "./lib/ci-changes.cjs"`,
  ),
  anchored(
    "ci-changes-test-import",
    "scripts/check-changed.test.ts",
    `from "../.github/scripts/ci-changes.cjs"`,
    `from "./lib/ci-changes.cjs"`,
  ),
  anchored(
    "ci-changes-test-copy",
    "scripts/check-changed.test.ts",
    `".github/scripts/ci-changes.cjs"`,
    `"scripts/lib/ci-changes.cjs"`,
  ),
];

/** One workspace block of `knip.jsonc`, up to its closing brace at the same depth. */
const knipBlock = (name) =>
  anchored(
    `knip ${name}`,
    "knip.jsonc",
    new RegExp(`^ {4}"${name}": \\{\\n[^]*?^ {4}\\},\\n`, "m"),
    "",
  );

const knip = [
  ...[
    "evals",
    "apps/docs",
    "apps/marketing",
    "infra/task-cache",
    "infra/state-key",
    "infra/relay",
  ].map(knipBlock),
  anchored("knip-root-project", "knip.jsonc", `, ".github/**/*.cjs"]`, "]"),
  anchored(
    "knip-review-service",
    "knip.jsonc",
    / *\/\/ CodeRabbit loads its configuration by filename\.\n *"\.coderabbit\.config\.ts",\n/,
    "",
  ),
  anchored("knip-root-entries", "knip.jsonc", /^ *"\.github\/scripts\/[\w-]+\.cjs",\n/m, "", 3),
  anchored(
    "knip-root-tests",
    "knip.jsonc",
    /^ *"vite(?:st)?": \{ "entry": \["\.github[^\n]*\n/m,
    "",
    2,
  ),
];

/** Upstream tests that read a file we leave out. */
const tests = [
  anchored(
    "workflow-test",
    "scripts/build-desktop-artifact.test.ts",
    /^ {2}it\.effect\("packages the macOS preview's PR bundle as untrusted"[^]*?^ {2}\);\n\n/m,
    "",
  ),
  anchored(
    "workflow-test-imports",
    "scripts/build-desktop-artifact.test.ts",
    /^import (?:\* as Schema|\{ fromYaml \}) from [^\n]*\n/gm,
    "",
    2,
  ),
];

const pictures = [
  ["docs/user/thread-sidebar.md", 2],
  ["docs/user/providers-codex.md", 1],
  ["docs/internals/11_mobile-layout.md", 2],
].map(([file, sites]) =>
  anchored(`pictures ${file}`, file, /!\[[^\]]*\]\(\.\/images\/[\w.-]+\)\n\n?/, "", sites),
);

export const edits = [
  ...pictures,
  ...phoneCode,
  ...taskCache,
  ...workspace,
  ...ciChanges,
  ...knip,
  ...tests,
];
