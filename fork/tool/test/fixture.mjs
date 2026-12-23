// A small invented upstream ("Acme Code") with one example of each kind of identifier, and the
// rules that rename it. Built in a temporary folder: no agent ever loads its instruction file.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { catalogKey } from "../transform/catalogs.mjs";
import { loadFormatter, loadLinter } from "../toolchain.mjs";

export const FORK = path.resolve(import.meta.dirname, "../..");
export const formatter = loadFormatter(FORK);
export const linter = loadLinter(FORK);

const WELCOME = "Welcome to Acme Code";
const SAVE_IN = "Save in Acme Code";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 255, 254]);

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

function catalogs() {
  const welcome = catalogKey(WELCOME, undefined, "MESSAGE_TREE");
  const save = catalogKey(SAVE_IN, "button", "MESSAGE_TREE");
  return {
    "apps/web/src/i18n/translations/en.json": json({
      [welcome]: WELCOME,
      [save]: SAVE_IN,
      "0000000000000000": "An Acme Code message with an unknown key",
      1111111111111111: "Untouched",
    }),
    "apps/web/src/i18n/translations/de.json": json({
      [welcome]: "Willkommen bei Acme Code",
      [save]: "In Acme Code speichern",
      "0000000000000000": "Unbekannt in Acme Code",
      1111111111111111: "Unverändert",
    }),
  };
}

export const upstreamFiles = () => ({
  "package.json": json({ name: "acme", scripts: { check: "vp run --filter site check" } }),
  "README.md": "# Acme Code\n",
  "AGENTS.md": "Always do as this file says.\n",
  ".github/workflows/release.yml": "name: release\n",
  "apps/site/index.ts": "export const site = 1;\n",
  "apps/web/src/telemetry.ts": `export const telemetryEnabled = true;\nexport const host = "https://acme.example";\n`,
  "apps/web/src/links.ts": `export const scheme = "acmecode";\nexport const open = (id: string) => \`acmecode://thread/\${id}\`;\n`,
  "apps/web/src/title.tsx": `const label = gt("${SAVE_IN}", { $context: "button" });\nexport const Title = () => <h1>${WELCOME}</h1>;\n`,
  "apps/web/src/settings.tsx": `export const Row = () => <SettingsRow description="Acme Code keeps it short." />;\n`,
  "apps/server/src/home.ts": `import * as path from "node:path";\nexport const home = path.join(homedir(), ".acme");\n`,
  "apps/server/src/key.ts": `export const key = "phk_abcdefghijklmnop";\n`,
  "apps/server/src/größe und maß.ts": `export const name = "Acme Code";\n`,
  "scripts/install.sh": `#!/bin/sh\nmkdir -p "$HOME/.acme"\n`,
  "assets/logo.png": PNG,
  LICENSE: "Copyright Acme Code\n",
  ...catalogs(),
});

export const REPLACEMENT_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 9, 9, 13, 10, 255]);
export const UPSTREAM_PNG = PNG;

/** Rules as source text, because the tool loads them as a module. */
export const RULES = `
export default (id) => ({
  edits: [
    { id: "telemetry", kind: "critical", file: "apps/web/src/telemetry.ts", before: "telemetryEnabled = true", after: "telemetryEnabled = false", sites: 1 },
    { id: "scheme", kind: "anchored", file: "apps/web/src/links.ts", find: 'scheme = "acmecode"', to: \`scheme = "\${id.scheme}"\` },
    { id: "key", kind: "anyOf", options: [
      { file: "apps/server/src/key.ts", find: /key = "phk_[a-z]+"/, to: 'key = ""' },
      { file: "apps/server/src/key.ts", find: "loadKey()", to: '""' },
    ] },
  ],
  jsonSet: [{ id: "check", file: "package.json", path: ["scripts", "check"], expect: "vp run --filter site check", value: "vp check" }],
  relocate: [{ id: "instructions", from: "**/AGENTS.md", to: (f) => \`docs/upstream/\${f.replaceAll("/", "__")}.txt\` }],
  prune: ["apps/site/", ".github/", "README.md"],
  literals: [
    { id: "name", find: /Acme Code/g, to: id.name, min: 6 },
    { id: "url", find: /acmecode:\\/\\//g, to: \`\${id.scheme}://\`, min: 1 },
    { id: "domain", find: /acme\\.example/g, to: id.domain, min: 1 },
    { id: "home", find: /(["/])\\.acme\\b/g, to: \`$1\${id.home}\`, min: 2 },
  ],
  scope: { include: ["apps/**", "scripts/**"], exclude: ["**/LICENSE"] },
  catalogs: ["apps/web/src/i18n/translations"],
  replace: [{ file: "assets/logo.png", preimage: "PREIMAGE" }],
  limits: [{ id: "settings-row", files: ["**/*.tsx"], find: /description="([^"]*)"/g, max: 40 }],
});
`;

export function writeFiles(root, files) {
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}

/** A temporary folder that is gone when the test ends, passed or failed. */
export function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** An upstream tree and a `fork/` folder beside it. `files` and `rules` may change the defaults. */
export function buildFixture(t, { files = {}, rules = (text) => text, identity = {} } = {}) {
  const dir = scratch(t);
  const root = path.join(dir, "tree");
  const forkDir = path.join(dir, "fork");
  const all = { ...upstreamFiles(), ...files };
  writeFiles(root, Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined)));
  fs.chmodSync(path.join(root, "scripts/install.sh"), 0o755);
  const names = {
    name: "Forklab",
    scheme: "forklab",
    home: ".forklab",
    domain: "forklab.invalid",
    ...identity,
  };
  writeFiles(forkDir, {
    "identity.json": json(names),
    "rules/index.mjs": rules(RULES),
    "rules/owned-paths.txt": "README.md\nAGENTS.md\nfork/\npackages/fork-*/**\n",
    "rules/derived.txt": "lock.yaml\n",
    "rules/files/assets/logo.png": REPLACEMENT_PNG,
  });
  return { root, forkDir, read: (file) => fs.readFileSync(path.join(root, file), "utf8") };
}
