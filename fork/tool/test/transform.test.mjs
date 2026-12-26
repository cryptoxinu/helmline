import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { catalogKey } from "../transform/catalogs.mjs";
import { transform } from "../transform/index.mjs";
import { DirTree, sha256 } from "../transform/tree.mjs";
import * as fixture from "./fixture.mjs";

const run = ({ root, forkDir }, formatter = fixture.formatter) =>
  transform({ root, forkDir, formatter });
const failuresOf = async (built) => (await run(built)).failures;
const only = (failures, rule) => {
  assert.deepEqual(
    failures.map((f) => f.rule),
    [rule],
    JSON.stringify(failures),
  );
  return failures[0];
};

test("the same input gives the same tree", async (t) => {
  const [a, b] = [fixture.buildFixture(t), fixture.buildFixture(t)];
  assert.deepEqual(await failuresOf(a), []);
  assert.deepEqual(await failuresOf(b), []);
  assert.equal(new DirTree(a.root).hash(), new DirTree(b.root).hash());
});

test("every kind of identifier is renamed", async (t) => {
  const built = fixture.buildFixture(t);
  assert.deepEqual(await failuresOf(built), []);
  assert.match(built.read("apps/web/src/telemetry.ts"), /telemetryEnabled = false/);
  assert.match(built.read("apps/web/src/telemetry.ts"), /https:\/\/forklab\.invalid/);
  assert.match(built.read("apps/web/src/links.ts"), /scheme = "forklab"/);
  assert.match(built.read("apps/web/src/links.ts"), /`forklab:\/\/thread/);
  assert.match(built.read("apps/server/src/home.ts"), /"\.forklab"/);
  assert.match(built.read("apps/server/src/key.ts"), /key = ""/);
  assert.equal(JSON.parse(built.read("package.json")).scripts.check, "vp check");
});

test("pruned files are gone, instructions are inert, the licence is untouched", async (t) => {
  const built = fixture.buildFixture(t);
  await run(built);
  const files = new DirTree(built.root).list();
  assert.ok(!files.some((f) => f.startsWith("apps/site") || f.startsWith(".github")));
  assert.ok(!files.includes("AGENTS.md"));
  assert.ok(files.includes("docs/upstream/AGENTS.md.txt"));
  assert.ok(!fs.existsSync(path.join(built.root, ".github")), "empty folders are removed");
  assert.equal(built.read("LICENSE"), "Copyright Acme Code\n");
});

test("names with spaces and umlauts, file modes and binaries survive", async (t) => {
  const built = fixture.buildFixture(t);
  await run(built);
  const tree = new DirTree(built.root);
  assert.match(built.read("apps/server/src/größe und maß.ts"), /"Forklab"/);
  assert.equal(tree.mode("scripts/install.sh"), "100755");
  assert.match(built.read("scripts/install.sh"), /\$HOME\/\.forklab/);
  assert.deepEqual(tree.read("assets/logo.png"), fixture.REPLACEMENT_PNG);
});

test("a settings file in a parent folder changes nothing", async (t) => {
  const files = { "apps/web/src/body.ts": `function f(){return "Acme Code"}\n` };
  const hashes = [];
  for (const size of [2, 6]) {
    const built = fixture.buildFixture(t, { files });
    const settings = `root = true\n[*]\nindent_style = space\nindent_size = ${size}\n`;
    fs.writeFileSync(path.join(path.dirname(built.root), ".editorconfig"), settings);
    fs.writeFileSync(path.join(path.dirname(built.root), ".gitignore"), size === 6 ? "*\n" : "");
    assert.deepEqual(await failuresOf(built), []);
    hashes.push(new DirTree(built.root).hash());
  }
  assert.equal(hashes[0], hashes[1]);
});

test("upstream's own editor settings apply and are left as they were", async (t) => {
  const settings = "[*.ts]\nindent_style = space\nindent_size = 4\n";
  const body = `function f(){return "Acme Code"}\n`;
  const files = { ".editorconfig": settings, "apps/web/src/body.ts": body };
  const built = fixture.buildFixture(t, { files });
  assert.deepEqual(await failuresOf(built), []);
  assert.match(built.read("apps/web/src/body.ts"), /\n {4}return/);
  assert.equal(built.read(".editorconfig"), settings);
});

test("nothing is written through a symlink that a rule names", async (t) => {
  const built = fixture.buildFixture(t);
  const logo = path.join(built.root, "assets/logo.png");
  fs.renameSync(logo, path.join(built.root, "assets/other.png"));
  fs.symlinkSync("other.png", logo);
  assert.match(only(await failuresOf(built), "replace").reason, /symlink/);
  assert.deepEqual(new DirTree(built.root).read("assets/other.png"), fixture.UPSTREAM_PNG);

  const tree = new DirTree(built.root);
  fs.symlinkSync(path.dirname(built.root), path.join(built.root, "out"));
  assert.throws(() => tree.write("out/file.txt", "x"), /out is a symlink/);
  assert.throws(() => tree.remove("out/fork/identity.json"), /out is a symlink/);
});

test("a symlink is left as it is and never written through", async (t) => {
  const built = fixture.buildFixture(t);
  const outside = path.join(path.dirname(built.root), "outside.ts");
  fs.writeFileSync(outside, `export const name = "Acme Code";\n`);
  fs.symlinkSync(outside, path.join(built.root, "apps/web/src/link.ts"));
  assert.deepEqual(await failuresOf(built), []);
  assert.equal(fs.readFileSync(outside, "utf8"), `export const name = "Acme Code";\n`);
  assert.equal(new DirTree(built.root).mode("apps/web/src/link.ts"), "120000");
});

test("translations follow the renamed English text", async (t) => {
  const built = fixture.buildFixture(t);
  const report = await run(built);
  const german = JSON.parse(built.read("apps/web/src/i18n/translations/de.json"));
  const english = JSON.parse(built.read("apps/web/src/i18n/translations/en.json"));
  const welcome = catalogKey("Welcome to Forklab", undefined, "MESSAGE_TREE");
  const save = catalogKey("Save in Forklab", "button", "MESSAGE_TREE");
  assert.equal(german[welcome], "Willkommen bei Forklab");
  assert.equal(german[save], "In Forklab speichern");
  assert.equal(english[welcome], "Welcome to Forklab");
  assert.equal(german["1111111111111111"], "Unverändert");
  assert.equal(german["0000000000000000"], undefined, "no wrong text under an unknown key");
  assert.ok(report.notices.some((n) => n.rule === "catalogs" && n.reason.includes("English")));
});

test("a message whose line wraps differently after a rename keeps its translation", async (t) => {
  const message = (...parts) => [...parts, { i: 1, k: "name" }];
  const key = catalogKey(message("Remove it in Acme Code", " "), undefined, "JSX");
  const dir = "apps/web/src/i18n/translations";
  const files = {
    [`${dir}/en.json`]: JSON.stringify({ [key]: message("Remove it in Acme Code", " ") }),
    [`${dir}/de.json`]: JSON.stringify({ [key]: message("In Acme Code entfernen", " ") }),
  };
  const withJoin = (find) => (r) =>
    r.replace("min: 6", "min: 1").replace("replace: [", `joins: ["${find}"], replace: [`);
  const built = fixture.buildFixture(t, { files, rules: withJoin("Remove it in") });
  assert.deepEqual(await failuresOf(built), []);
  const joined = catalogKey(message("Remove it in Forklab "), undefined, "JSX");
  assert.deepEqual(JSON.parse(built.read(`${dir}/de.json`)), {
    [joined]: message("In Forklab entfernen "),
  });
  const stale = fixture.buildFixture(t, { files, rules: withJoin("No such text") });
  assert.match(only(await failuresOf(stale), "joins").reason, /0 messages match 1 rules/);
});

test("the translations of a sentence that a rule takes out go with it", async (t) => {
  const dir = "apps/web/src/i18n/translations";
  const key = catalogKey("We collect data", undefined, "MESSAGE_TREE");
  const files = {
    [`${dir}/en.json`]: JSON.stringify({ [key]: "We collect data" }),
    [`${dir}/de.json`]: JSON.stringify({ [key]: "Wir sammeln Daten" }),
  };
  const withDrop = (find) => (r) =>
    r.replace("min: 6", "min: 1").replace("replace: [", `drops: ["${find}"], replace: [`);
  const built = fixture.buildFixture(t, { files, rules: withDrop("We collect") });
  assert.deepEqual(await failuresOf(built), []);
  assert.deepEqual(JSON.parse(built.read(`${dir}/de.json`)), {});
  const stale = fixture.buildFixture(t, { files, rules: withDrop("No such text") });
  assert.match(only(await failuresOf(stale), "drops").reason, /0 messages match 1 rules/);
});

test("a translation survives when only its context is renamed", async (t) => {
  const key = catalogKey("Open", "Acme Code", "MESSAGE_TREE");
  const dir = "apps/web/src/i18n/translations";
  const files = {
    [`${dir}/en.json`]: JSON.stringify({ [key]: "Open" }),
    [`${dir}/fr.json`]: JSON.stringify({ [key]: "Ouvrir" }),
    [`${dir}/de.json`]: undefined,
    "apps/web/src/open.tsx": `gt("Open", { $context: "Acme Code" });\n`,
  };
  const rules = (r) => r.replace("min: 6", "min: 1");
  const built = fixture.buildFixture(t, { files, rules });
  assert.deepEqual(await failuresOf(built), []);
  const renamed = catalogKey("Open", "Forklab", "MESSAGE_TREE");
  assert.deepEqual(JSON.parse(built.read(`${dir}/fr.json`)), { [renamed]: "Ouvrir" });
});

test("a literal under its minimum fails", async (t) => {
  const built = fixture.buildFixture(t, { rules: (r) => r.replace("min: 6", "min: 60") });
  assert.match(only(await failuresOf(built), "name").reason, /expected at least 60/);
});

test("a literal with `files` changes those files alone, and no catalog", async (t) => {
  const rules = (r) =>
    r.replace(
      '{ id: "name"',
      '{ id: "owner", files: ["**/*.test.ts"], find: /Save/g, to: "Keep", min: 1 },\n    { id: "name"',
    );
  const files = {
    "apps/web/src/a.test.ts": `const a = "Save";\n`,
    "apps/web/src/a.ts": `const a = "Save";\n`,
  };
  const built = fixture.buildFixture(t, { rules, files });
  assert.deepEqual(await failuresOf(built), []);
  assert.equal(built.read("apps/web/src/a.test.ts"), `const a = "Keep";\n`);
  assert.equal(built.read("apps/web/src/a.ts"), `const a = "Save";\n`);
  assert.match(built.read("apps/web/src/i18n/translations/en.json"), /Save in Forklab/);
});

test("anyOf with no match and with two matches fails", async (t) => {
  const none = { "apps/server/src/key.ts": `export const key = other();\n` };
  const both = { "apps/server/src/key.ts": `export const key = "phk_a";\nloadKey();\n` };
  const zero = only(await failuresOf(fixture.buildFixture(t, { files: none })), "key");
  const two = only(await failuresOf(fixture.buildFixture(t, { files: both })), "key");
  assert.match(zero.reason, /0 did/);
  assert.match(two.reason, /2 did/);
});

test("a critical rule fails when upstream changes the text around the same words", async (t) => {
  const files = {
    "apps/web/src/telemetry.ts": `export const telemetryEnabled: boolean = true;\nexport const host = "https://acme.example";\n`,
  };
  const failure = only(await failuresOf(fixture.buildFixture(t, { files })), "telemetry");
  assert.equal(failure.file, "apps/web/src/telemetry.ts");
});

test("a critical rule fails when a second site appears", async (t) => {
  const line = "export const telemetryEnabled = true;\n";
  const files = { "apps/web/src/telemetry.ts": `${line}// ${line}const host = "acme.example";\n` };
  const failure = only(await failuresOf(fixture.buildFixture(t, { files })), "telemetry");
  assert.match(failure.reason, /found 2/);
});

test("replacing a file upstream removed fails; a changed one is reported", async (t) => {
  const gone = fixture.buildFixture(t, { files: { "assets/logo.png": undefined } });
  assert.equal(only(await failuresOf(gone), "replace").file, "assets/logo.png");

  const changed = await run(fixture.buildFixture(t));
  assert.ok(changed.notices.some((n) => n.rule === "replace"));
  const known = sha256(fixture.UPSTREAM_PNG);
  const same = await run(fixture.buildFixture(t, { rules: (r) => r.replace("PREIMAGE", known) }));
  assert.ok(!same.notices.some((n) => n.rule === "replace"));
});

test("a replaced file that another rule moves, prunes or edits fails", async (t) => {
  const move = (r) =>
    r.replace(
      "relocate: [",
      `relocate: [{ id: "m", from: "assets/logo.png", to: "assets/new.png" }, `,
    );
  const prune = (r) => r.replace("prune: [", `prune: ["assets/logo.png", `);
  for (const rules of [move, prune]) {
    const failure = only(await failuresOf(fixture.buildFixture(t, { rules })), "replace");
    assert.match(failure.reason, /another rule/);
  }
});

test("replaced and moved text files are formatted and measured", async (t) => {
  const long = `export   const row = <SettingsRow description="${"x".repeat(41)}" />\n`;
  const rules = (r) =>
    r
      .replace("relocate: [", `relocate: [{ id: "m", from: "apps/raw.txt", to: "apps/raw.tsx" }, `)
      .replace("replace: [", `replace: [{ file: "apps/web/src/settings.tsx", preimage: "" }, `);
  const built = fixture.buildFixture(t, { rules, files: { "apps/raw.txt": long } });
  const replacement = path.join(built.forkDir, "rules/files/apps/web/src/settings.tsx");
  fs.mkdirSync(path.dirname(replacement), { recursive: true });
  fs.writeFileSync(replacement, long);
  const failures = await failuresOf(built);
  const files = ["apps/raw.tsx:1", "apps/web/src/settings.tsx:1"];
  assert.deepEqual(failures.map((f) => f.file).sort(), files);
  assert.match(built.read("apps/raw.tsx"), /^export const row/);
});

test("a pattern that prunes nothing fails", async (t) => {
  const built = fixture.buildFixture(t, {
    rules: (r) => r.replace('"apps/site/"', '"apps/gone/"'),
  });
  assert.match(only(await failuresOf(built), "prune").reason, /apps\/gone/);
});

test("an upstream file at a path we own stops the run", async (t) => {
  const files = { "packages/fork-core/index.ts": "export {};\n" };
  const failure = only(await failuresOf(fixture.buildFixture(t, { files })), "paths");
  assert.equal(failure.file, "packages/fork-core/index.ts");
});

test("a changed value under jsonSet stops the run", async (t) => {
  const files = { "package.json": `{ "scripts": { "check": "new" } }\n` };
  only(await failuresOf(fixture.buildFixture(t, { files })), "check");
});

test("a formatted file stays formatted when a rename changes its width", async (t) => {
  // Fits the line width with the old name and no longer does with the new one.
  const call = (name) =>
    `run("${name}", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbbbbbbbbbbbb");`;
  const files = { "apps/web/src/wide.ts": `${call("Acme Code")}\n` };
  const built = fixture.buildFixture(t, {
    files,
    identity: { name: "A Much Longer Product Name" },
    rules: (r) => r.replace("max: 40", "max: 400"),
  });
  assert.deepEqual(await failuresOf(built), []);
  assert.match(built.read("apps/web/src/wide.ts"), /^run\(\n {2}"A Much Longer Product Name",\n/);
});

test("a string that grew past upstream's limit is reported with its line", async (t) => {
  const built = fixture.buildFixture(t, { identity: { name: "A Much Longer Product Name" } });
  const failure = only(await failuresOf(built), "settings-row");
  assert.match(failure.file, /settings\.tsx:\d+$/);
});

test("generated files are not formatted", async (t) => {
  const ugly = `export   const   name="Acme Code"\n`;
  const files = { "apps/web/src/routeTree.gen.ts": ugly, "apps/web/src/ugly.ts": ugly };
  const built = fixture.buildFixture(t, { files });
  assert.deepEqual(await failuresOf(built), []);
  assert.equal(built.read("apps/web/src/routeTree.gen.ts"), `export   const   name="Forklab"\n`);
  assert.equal(built.read("apps/web/src/ugly.ts"), `export const name = "Forklab";\n`);
});

test("scratch files are gone after a failure half way", async (t) => {
  const tmp = fixture.scratch(t);
  const previous = process.env.TMPDIR;
  const built = fixture.buildFixture(t);
  process.env.TMPDIR = tmp;
  try {
    const broken = { ...fixture.formatter, command: ["/nonexistent/formatter"] };
    const report = await run(built, broken);
    assert.equal(only(report.failures, "format").rule, "format");
    fs.writeFileSync(path.join(built.root, "package.json"), "not json");
    await assert.rejects(run(built));
    assert.deepEqual(fs.readdirSync(tmp), []);
    assert.ok(!new DirTree(built.root).list().some((file) => file.startsWith(".fork")));
  } finally {
    if (previous === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previous;
  }
});

test("the formatter's settings are upstream's", () => {
  const code = fs.readFileSync(
    path.resolve(import.meta.dirname, "../../../vite.config.ts"),
    "utf8",
  );
  const block = code.match(/^ {2}fmt: \{\n[^]*?^ {2}\},\n/m)[0].replace(/^\s*\/\/.*$/gm, "");
  const plain = (text) => text.replace(/["\s]/g, "").replace(/,(?=[\]}]|$)/g, "");
  assert.equal(plain(block), `fmt:${plain(JSON.stringify(fixture.formatter.config))}`);
});
