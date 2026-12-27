// Pages of upstream's guide about what is not here: its hosted service, its releases, its usage data.
// The rest of the guide stays as reading. A link to a page that is gone leads to the one of ours.
const user = (...names) => names.map((name) => `docs/user/${name}.md`);

export const prune = [
  ...user("README", "faq", "guest-links", "install", "mobile-notifications", "remote-access"),
  // `t3-connect-troubleshooting.md` stays: a test of upstream's compares its headings with the code.
  ...user("telemetry", "updating", "welcome-page"),
  // Ours is in its place.
  "docs/README.md",
  "docs/internals/06_t3-connect.md",
  "docs/internals/07_server-updates.md",
  "docs/internals/08_product-analytics.md",
  "docs/operations/02_connect-setup.md",
  "docs/operations/03_release.md",
  "docs/operations/05_relay-observability.md",
];

export const edits = [
  {
    kind: "anchored",
    id: "guide-phone",
    file: "apps/mobile/README.md",
    find: /^> To install the released app[^\n]*$/m,
    to: "> To put the app on your iPhone, see [APPLE-SETUP.md](../../docs/fork/APPLE-SETUP.md).",
    sites: 1,
  },
];

const GUIDE = ["docs/user/*.md", "docs/internals/*.md", "docs/operations/*.md"];
const linkTo = (pages) =>
  new RegExp(`\\]\\((?:\\./|\\.\\./\\w+/)?(?:${pages.join("|")})\\.md(?:#[\\w-]+)?\\)`, "g");
const CONNECTING = ["guest-links", "mobile-notifications", "remote-access", "0[267]_[\\w-]+"];
const RUNNING = ["install", "updating", "welcome-page", ...CONNECTING];

/** They run before the names are changed. */
export const literals = (n) => {
  const page = `https://github.com/${n.repo}/blob/main/docs/fork/RUNNING.md`;
  const gone = (name) =>
    new RegExp(`https://github\\.com/[\\w-]+/[\\w-]+/blob/main/docs/user/${name}`, "g");
  return [
    {
      id: "guide-to-running",
      files: GUIDE,
      find: linkTo(RUNNING),
      to: "](../fork/RUNNING.md)",
      min: 20,
    },
    {
      id: "guide-to-privacy",
      files: GUIDE,
      find: linkTo(["telemetry", "faq", "08_product-analytics"]),
      to: "](../fork/PRIVACY.md)",
      min: 2,
    },
    {
      id: "guide-to-ci",
      files: GUIDE,
      find: linkTo(["03_release", "05_relay-observability"]),
      to: "](../fork/CI.md)",
      min: 1,
    },
    { id: "guide-to-start", files: GUIDE, find: linkTo(["README"]), to: "](../README.md)", min: 0 },
    {
      id: "accounts-page",
      files: ["packages/client-runtime/src/newProvider.ts"],
      find: gone("faq\\.md#[\\w-]+"),
      to: `${page}#several-accounts`,
      min: 1,
    },
    {
      id: "updating-page",
      files: [
        "packages/contracts/src/server.ts",
        "packages/client-runtime/src/state/server.test.ts",
      ],
      find: /docs\/user\/updating\.md/g,
      to: "docs/fork/RUNNING.md",
      min: 3,
    },
  ];
};
