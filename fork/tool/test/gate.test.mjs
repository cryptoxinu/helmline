import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { checkArchitecture } from "../gate/architecture.mjs";
import { formatHits, gate } from "../gate/index.mjs";
import { readCommit, readWorktree } from "../gate/sources.mjs";
import { checkVendor } from "../gate/vendor.mjs";
import { loadClassifier } from "../transform/paths.mjs";
import { sha256 } from "../transform/tree.mjs";
import { FORK, linter, scratch, writeFiles } from "./fixture.mjs";

const layers = JSON.parse(fs.readFileSync(path.join(FORK, "gates/layers.json"), "utf8"));
const classify = loadClassifier(FORK);
const toFiles = (files) =>
  Object.entries(files).map(([file, text]) => ({ path: file, data: Buffer.from(text) }));

/** A correct little product: every case below breaks one thing in it. */
const GOOD = {
  "packages/fork-core/package.json": `{ "name": "@fork/core", "exports": { "./*": "./src/x.ts", "./ids": "./src/ids.ts" } }`,
  "packages/fork-core/src/ids.ts": "export type Id = string;\n",
  "packages/fork-inbox/src/bucket.ts": `import type { Id } from "@fork/core/ids";\nexport const bucket = (id: Id) => id;\n`,
  "packages/fork-server/src/limits/README.md": "Limits.\n",
  "packages/fork-server/src/limits/port.ts": "export interface Usage { read(): number }\n",
  "packages/fork-server/src/limits/service.ts": `import type { Usage } from "./port.ts";\nexport const limits = (usage: Usage) => usage.read();\n`,
  "packages/fork-server/src/adapters/claude.ts": `import { usage } from "../../../../apps/server/src/usage.ts";\nexport const claude = usage;\n`,
  "apps/server/src/usage.ts": "export const usage = 1;\n",
  "apps/web/src/fork/home/Home.tsx": `import { bucket } from "../../../../../packages/fork-inbox/src/bucket.ts";\nexport const Home = () => <p>{bucket("a")}</p>;\n`,
};
const check = (extra) =>
  checkArchitecture(toFiles({ ...GOOD, ...extra }), { classify, layers, linter });

/** Exactly one problem, with this rule and file. */
function expectOne(extra, rule, file) {
  const problems = check(extra);
  assert.equal(problems.length, 1, JSON.stringify(problems, null, 1));
  assert.equal(problems[0].rule, rule);
  assert.equal(problems[0].file, file);
  return problems[0];
}

test("a correct tree has no problems", () => assert.deepEqual(check({}), []));

test("a screen may not import a server module", () => {
  const file = "apps/web/src/fork/home/Bad.tsx";
  const text = `import { limits } from "../../../../../packages/fork-server/src/limits/service.ts";\nexport const x = limits;\n`;
  const problem = expectOne({ [file]: text }, "layers", file);
  assert.match(problem.text, /screen file must not import server code/);
  assert.equal(problem.line, 1);
});

const UPSTREAM_IMPORTS = {
  directly: `import { usage } from "../../../../apps/server/src/usage.ts";\nexport const x = usage;\n`,
  "through a re-export": `export { usage } from "../../../../apps/server/src/usage.ts";\n`,
  "through a dynamic import": `export const x = () => import("../../../../apps/server/src/usage.ts");\n`,
  "inside a template":
    'export const x = () => `a ${import("../../../../apps/server/src/usage.ts")} b`;\n',
  "after a comment and a string with quotes": `const s = "it's // fine"; /* " */\nimport { usage } from "../../../../apps/server/src/usage.ts";\nexport const x = [s, usage];\n`,
  "by package name": `import { usage } from "@acme/server/usage";\nexport const x = usage;\n`,
};
for (const [how, text] of Object.entries(UPSTREAM_IMPORTS)) {
  test(`a feature module may not import upstream ${how}`, () => {
    const file = "packages/fork-server/src/limits/bad.ts";
    const upstream = {
      "apps/server/package.json": `{ "name": "@acme/server", "exports": { "./usage": { "import": "./src/usage.ts" } } }`,
    };
    const problem = expectOne({ ...upstream, [file]: text }, "layers", file);
    assert.match(problem.text, /upstream code/);
  });
}

test("a screen may not import upstream through the web alias", () => {
  const file = "apps/web/src/fork/home/Bad.tsx";
  const files = {
    "apps/web/src/store.ts": "export const s = 1;\n",
    [file]: `import { s } from "~/store";\nexport const x = s;\n`,
  };
  expectOne(files, "layers", file);
});

test("a composition root binds its own app only", () => {
  const file = "apps/web/src/fork/compose.tsx";
  const own = `import { Home } from "./home/Home.tsx";\nexport const x = Home;\n`;
  assert.deepEqual(check({ [file]: own }), []);
  const store = { "apps/web/src/store.ts": "export const s = 1;\n" };
  expectOne({ ...store, [file]: `import "~/store";\n` }, "layers", file);
  const server = `import "../../../../packages/fork-server/src/limits/service.ts";\n`;
  assert.match(expectOne({ [file]: server }, "layers", file).text, /only its own app/);
});

test("package exports with a pattern are followed, unknown ones are missing", () => {
  const files = {
    "packages/fork-core/package.json": `{ "name": "@fork/core", "exports": { "./*": "./src/*.ts" } }`,
    "packages/fork-core/src/a.ts": `import "@fork/core/b";\n`,
    "packages/fork-core/src/b.ts": `import "./a.ts";\n`,
  };
  expectOne(files, "cycles", "packages/fork-core/src/b.ts");
  const file = "packages/fork-server/src/limits/bad.ts";
  expectOne({ [file]: `import "@fork/core/gone";\n` }, "imports", file);
});

test("a story of ours belongs to the server layer", () => {
  assert.deepEqual(check({ "apps/server/stories/ForkA.story.ts": "export const x = 1;\n" }), []);
});

test("a computed import and a missing file are reported", () => {
  const file = "packages/fork-server/src/limits/bad.ts";
  expectOne({ [file]: "export const x = (name: string) => import(name);\n" }, "imports", file);
  expectOne({ [file]: `import "./gone.ts";\n` }, "imports", file);
});

test("an import cycle is reported once", () => {
  const dir = "packages/fork-server/src/limits";
  const files = {
    [`${dir}/a.ts`]: `import { b } from "./b.ts";\nexport const a = () => b;\n`,
    [`${dir}/b.ts`]: `import { a } from "./a.ts";\nexport const b = () => a;\n`,
  };
  assert.match(expectOne(files, "cycles", `${dir}/b.ts`).text, /a\.ts -> .*b\.ts -> .*a\.ts/);
});

test("one feature may not reach into another", () => {
  const file = "packages/fork-server/src/crews/run.ts";
  const files = {
    "packages/fork-server/src/crews/README.md": "Crews.\n",
    [file]: `import { limits } from "../limits/service.ts";\nexport const x = limits;\n`,
  };
  expectOne(files, "features", file);
});

test("a contract does no input or output", () => {
  const file = "packages/fork-core/src/load.ts";
  expectOne({ [file]: `export const load = () => fetch("/x");\n` }, "no-io", file);
  expectOne({ [file]: `import * as fs from "node:fs";\nexport const x = fs;\n` }, "no-io", file);
});

test("a provider name belongs in an adapter, not in a feature", () => {
  const file = "packages/fork-server/src/limits/bad.ts";
  expectOne(
    { [file]: `export const isIt = (p: string) => p === "claudeAgent";\n` },
    "provider-name",
    file,
  );
  expectOne({ [file]: `export const p = "gemini";\n` }, "provider-name", file);
  expectOne({ [file]: "export const useOpenAI = 1;\n" }, "provider-name", file);
  assert.deepEqual(check({ [file]: "export const encodeXml = () => 1;\n" }), []);
  assert.deepEqual(check({ [file]: "// Claude reports this late.\nexport const x = 1;\n" }), []);
  const capabilities = "packages/fork-core/src/capabilities/list.ts";
  assert.deepEqual(check({ [capabilities]: `export const names = ["codex"];\n` }), []);
});

const lines = (count) => "export {};\n".repeat(count);

test("file sizes: 400 lines for a source file, 300 for a screen", () => {
  const source = "packages/fork-server/src/limits/long.ts";
  const screen = "apps/web/src/fork/home/Long.tsx";
  assert.deepEqual(check({ [source]: lines(400), [screen]: lines(300) }), []);
  assert.match(expectOne({ [source]: lines(401) }, "file-size", source).text, /401/);
  const common = "packages/fork-server/src/limits/long.cts";
  expectOne({ [common]: lines(401) }, "file-size", common);
  assert.match(expectOne({ [screen]: lines(301) }, "file-size", screen).text, /301/);
});

test("a function may have 80 lines", () => {
  const file = "packages/fork-server/src/limits/long.ts";
  const body = (count) => `export function long() {\n${"  void 0;\n".repeat(count - 2)}}\n`;
  assert.deepEqual(check({ [file]: body(80) }), []);
  assert.equal(expectOne({ [file]: body(81) }, "function-size", file).line, 1);
  const inTest = "packages/fork-server/src/limits/long.test.ts";
  expectOne({ [inTest]: body(81) }, "function-size", inTest);
});

test("generated files, fixtures and upstream files are exempt", () => {
  const files = {
    "packages/fork-core/src/fixtures/big.ts": lines(900),
    "packages/fork-core/src/schema.generated.ts": lines(900),
    "apps/server/src/huge.ts": lines(900),
  };
  assert.deepEqual(check(files), []);
});

test("names that say nothing, and a feature without a README", () => {
  const banned = "packages/fork-server/src/limits/utils.ts";
  expectOne({ [banned]: "export {};\n" }, "names", banned);
  const files = { "packages/fork-server/src/crews/run.ts": "export {};\n" };
  expectOne(files, "readme", "packages/fork-server/src/crews");
});

const VENDOR = {
  rules: [
    { id: "brand", pattern: "Acme Code" },
    { id: "domain", pattern: "acme\\.example" },
  ],
  allow: [{ rule: "brand", path: "NOTICE", why: "attribution" }],
};

test("the vendor gate finds a name in a file no rule touched, a file name and a binary", () => {
  const { hits } = checkVendor(
    toFiles({
      "apps/odd/new.cfg": "one\ntwo acme.example\n",
      "docs/Acme Code.md": "x\n",
      "lib/tool.bin": "\0\0\0https://acme.example\0",
      NOTICE: "Based on Acme Code\n",
    }),
    VENDOR,
  );
  assert.deepEqual(
    hits.map((hit) => [hit.rule, hit.file, hit.line]),
    [
      ["domain", "apps/odd/new.cfg", 2],
      ["brand", "docs/Acme Code.md", 0],
      ["domain", "lib/tool.bin", 0],
    ],
  );
  assert.match(formatHits(hits)[0], /^apps\/odd\/new\.cfg:2 {2}\[domain\]/);
});

test("an allowance is exact: the same text elsewhere fails, and a folder needs the text", () => {
  const { hits, unused } = checkVendor(toFiles({ "apps/a.ts": "Acme Code" }), VENDOR);
  assert.equal(hits.length, 1);
  assert.deepEqual(unused, ["brand NOTICE"]);
  const allow = [{ rule: "brand", path: "test/**", why: "tests" }];
  assert.throws(() => checkVendor([], { ...VENDOR, allow }), /covers many files/);
  const exact = [{ ...allow[0], match: "Based on Acme Code" }];
  const files = toFiles({ "test/a.ts": "Based on Acme Code\n", "test/b.ts": "Acme Code\n" });
  assert.deepEqual(
    checkVendor(files, { ...VENDOR, allow: exact }).hits.map((h) => h.file),
    ["test/b.ts"],
  );
});

test("upstream's artwork is found by content, wherever it was copied", () => {
  const art = Buffer.from([1, 0, 2, 3]);
  const files = [{ path: "apps/x/copy.png", data: art }];
  const { hits } = checkVendor(files, VENDOR, new Set([sha256(art)]));
  assert.deepEqual(
    hits.map((h) => [h.rule, h.file]),
    [["upstream-artwork", "apps/x/copy.png"]],
  );
});

test("the shipped rules know upstream's pictures and URL schemes", () => {
  const run = (text) =>
    gate(toFiles({ "apps/mobile/app.config.ts": text }), { forkDir: FORK, linter }).hits;
  const [T3, FIELD] = [["t3", "code"].join(""), "scheme"];
  for (const end of ["", "-dev", "-preview"]) {
    assert.deepEqual(
      run(`  ${FIELD}: "${T3}${end}",\n`).map((h) => h.rule),
      ["vendor-scheme-field", "vendor-name"],
    );
  }
  assert.deepEqual(
    run(`const names = ["${T3}"];\n`).map((h) => h.rule),
    ["vendor-name"],
  );
  assert.deepEqual(run(`// oxlint-disable-next-line ${T3}/no-inline-schema-compile\n`), []);
  const hashes = fs.readFileSync(path.join(FORK, "gates/upstream-art.sha256"), "utf8");
  assert.ok(hashes.split("\n").filter((line) => /^[0-9a-f]{64}$/.test(line)).length > 100);
});

test("two names on one line are judged one by one", () => {
  const rules = [{ id: "brand", pattern: "Acme (?:Code|Connect)" }];
  const allow = [{ rule: "brand", path: "docs/*.md", match: "Acme Code", why: "the plan" }];
  const files = toFiles({
    "docs/a.md": "Acme Code and Acme Connect\n",
    "docs/b.md": "Acme Code\n",
  });
  assert.deepEqual(
    checkVendor(files, { rules, allow }).hits.map((h) => h.file),
    ["docs/a.md"],
  );
});

test("a commit is read from Git, a working folder from disk", (t) => {
  const repo = scratch(t);
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  git("init", "-q");
  writeFiles(repo, { "a b/ü.txt": "one\n", ".gitignore": "ignored\n" });
  git("add", "a b/ü.txt", ".gitignore");
  const who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];
  git(...who, "commit", "-qm", "x");
  writeFiles(repo, { "a b/ü.txt": "two\n", "new.txt": "new\n", ignored: "x" });
  const text = (files) => files.map((file) => [file.path, file.data.toString()]);
  assert.deepEqual(text(readCommit(repo, "HEAD")).at(-1), ["a b/ü.txt", "one\n"]);
  assert.deepEqual(text(readWorktree(repo)).slice(1), [
    ["a b/ü.txt", "two\n"],
    ["new.txt", "new\n"],
  ]);
});

test("this repository passes its own gate", () => {
  const { hits } = gate(readWorktree(path.dirname(FORK)), { forkDir: FORK, linter });
  assert.deepEqual(formatHits(hits), []);
});
