import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { pickCertificate, signedCopy } from "../mac-sign.mjs";

const [OWN, SHIPPING] = ["A".repeat(40), "B".repeat(40)];
const listing = (...rows) =>
  rows.map(([hash, name], at) => `  ${at + 1}) ${hash} "${name}: Someone (X)"`).join("\n");

test("the certificate for shipping goes before the one for development", () => {
  const both = listing([OWN, "Apple Development"], [SHIPPING, "Developer ID Application"]);
  assert.equal(pickCertificate(both), SHIPPING);
  assert.equal(pickCertificate(listing([OWN, "Apple Development"])), OWN);
});

test("without a certificate for apps it says what to do", () => {
  assert.throws(() => pickCertificate("     0 valid identities found"), /Xcode/);
  assert.throws(() => pickCertificate(listing([OWN, "Mac Installer"])), /Xcode/);
});

test("a second build replaces the signed copy of the first, and is checked", (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "fork-sign-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  fs.mkdirSync(path.join(out, "signed/Old.app"), { recursive: true });
  const calls = [];
  const run = (program, args) => {
    calls.push([path.basename(program), args[0]]);
    if (program.endsWith("ditto")) fs.mkdirSync(path.join(args[2], "New.app"), { recursive: true });
    return listing([OWN, "Apple Development"]);
  };
  assert.equal(signedCopy({ zip: "x.zip", out, run }), path.join(out, "signed/New.app"));
  assert.deepEqual(fs.readdirSync(path.join(out, "signed")), ["New.app"]);
  assert.deepEqual(calls.at(-1), ["codesign", "--verify"]);
});
