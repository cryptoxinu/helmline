import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";

const REPO = path.resolve(import.meta.dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(REPO, file), "utf8");

test("every rule the privacy page names exists", () => {
  const rules = fs.globSync("fork/rules/*.mjs", { cwd: REPO }).map(read).join("\n");
  const table = read("docs/fork/PRIVACY.md").split("## What was taken out of upstream")[1];
  const rows = table.split("\n").filter((line) => line.startsWith("| ") && line.includes("`"));
  const named = rows.flatMap((row) =>
    row
      .split("|")
      .at(-2)
      .match(/[\w.-]+(?=`)/g),
  );
  assert.ok(named.length > 10);
  for (const name of named) {
    const found = name.endsWith(".mjs")
      ? fs.existsSync(path.join(REPO, "fork/rules", name))
      : rules.includes(`"${name}"`);
    assert.ok(found, `${name} is on the privacy page, but no rule has that name`);
  }
});
