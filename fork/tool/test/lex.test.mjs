import assert from "node:assert/strict";
import { test } from "node:test";
import { findImports, withoutComments } from "../gate/lex.mjs";

const specifiers = (source) => findImports(source).map((found) => found.specifier);

test("every form of import is found", () => {
  const source = `
import "./side.ts";
import a from './a.ts';
import * as b from "./b.ts";
import {
  c,
  type D,
} from "./c.ts";
import e, { f } from "./e.ts";
import type { G } from "./g.ts";
export * from "./h.ts";
export { i } from "./i.ts";
const j = await import("./j.ts");
const k = require("./k.ts");
`;
  const found = findImports(source);
  const names = ["side", "a", "b", "c", "e", "g", "h", "i", "j", "k"];
  assert.deepEqual(
    found.map((f) => f.specifier),
    names.map((n) => `./${n}.ts`),
  );
  assert.deepEqual(
    found.filter((f) => f.typeOnly).map((f) => f.line),
    [10],
  );
});

test("text that only looks like an import is ignored", () => {
  assert.deepEqual(specifiers('// import "./a.ts";\n/* import "./b.ts"; */\n'), []);
  assert.deepEqual(specifiers('const s = `import x from "./a.ts"; ${`import "./b.ts"`}`;\n'), []);
  assert.deepEqual(specifiers(`const s = 'import "./a.ts"';\n`), []);
  assert.deepEqual(specifiers('export const from = "x";\nobject.import("./a.ts");\n'), []);
});

test("quotes in JSX text and in patterns do not hide what follows", () => {
  assert.deepEqual(specifiers(`const a = <p>it's</p>;\nimport "./a.ts";\n`), ["./a.ts"]);
  assert.deepEqual(specifiers(`const a = /["'\`/]/;\nimport "./a.ts";\n`), ["./a.ts"]);
  assert.deepEqual(specifiers(`const a = b / 2; // it's\nimport "./a.ts";\n`), ["./a.ts"]);
});

test("a computed import has no specifier", () => {
  assert.deepEqual(specifiers("import(name);\nimport(`./${name}.ts`);\n"), [undefined, undefined]);
});

test("removing comments keeps the lines", () => {
  const source = `a; // x\n/* y\n z */ b("// c");\n`;
  assert.equal(withoutComments(source), `a;     \n    \n      b("// c");\n`);
});
