import assert from "node:assert/strict";
import { test } from "node:test";
import { createClassifier, globToRegExp, loadClassifier } from "../transform/paths.mjs";
import { FORK } from "./fixture.mjs";

test("patterns: one star stays in a folder, two stars cross folders", () => {
  assert.ok(globToRegExp("a/*.ts").test("a/b.ts"));
  assert.ok(!globToRegExp("a/*.ts").test("a/b/c.ts"));
  assert.ok(globToRegExp("**/AGENTS.md").test("AGENTS.md"));
  assert.ok(globToRegExp("**/AGENTS.md").test("a/b/AGENTS.md"));
  assert.ok(globToRegExp("fork/").test("fork/tool/cli.mjs"));
  assert.ok(!globToRegExp("a.ts").test("abts"));
});

test("a path in two classes is an error", () => {
  const classify = createClassifier({ owned: ["a/"], derived: ["a/lock.yaml"] });
  assert.equal(classify("a/b"), "owned");
  assert.throws(() => classify("a/lock.yaml"), /both/);
});

test("the repository's own classes", () => {
  const classify = loadClassifier(FORK);
  assert.equal(classify("fork/tool/cli.mjs"), "owned");
  assert.equal(classify("packages/fork-core/src/ids.ts"), "owned");
  assert.equal(classify("pnpm-lock.yaml"), "derived");
  assert.equal(classify("apps/server/src/server.ts"), "upstream");
});
