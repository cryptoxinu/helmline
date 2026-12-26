import * as assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { connect, signedToken } from "../testflight/apple.mjs";
import * as bundles from "../testflight/bundles.mjs";
import { NO_TEAM, problemsOf } from "../testflight/check.mjs";
import { newestRun, prepare } from "../testflight/index.mjs";

const APP = "com.example.app";
const TEAM = "ABCDE12345";

const part = (id, more = {}) => ({
  name: id,
  id,
  version: "1.0",
  build: "7",
  rights: { "com.apple.security.application-groups": [`group.${APP}`] },
  ...more,
});
const app = (rights = {}, more = {}) => ({
  ...part(APP, { exempt: false, hasIcon: true, hasPrivacyList: true, ...more }),
  rights: { ...part(APP).rights, "aps-environment": "production", ...rights },
});
const extensions = [part(`${APP}.sharing`), part(`${APP}.widgets`)];
const asked = { bundleId: APP, team: TEAM, build: 7 };

test("a right archive has no problems", () => {
  const keychain = { "keychain-access-groups": [`${TEAM}.${APP}`] };
  assert.deepEqual(problemsOf([...extensions, app(keychain)], asked), []);
});

test("each thing Apple would refuse is named", () => {
  const wrong = [
    [[extensions[0], app()], /expected/],
    [[part(`${APP}.sharing`, { build: "6" }), extensions[1], app()], /build 6/],
    [[part(`${APP}.sharing`, { version: "2" }), extensions[1], app()], /version 2/],
    [[part(`${APP}.sharing`, { rights: {} }), extensions[1], app()], /app group/],
    [[...extensions, app({ "aps-environment": "development" })], /messages from Apple/],
    [[...extensions, app({ "keychain-access-groups": [`${NO_TEAM}.${APP}`] })], /keychain group/],
    [[...extensions, app({}, { exempt: undefined })], /encryption/],
    [[...extensions, app({}, { hasIcon: false })], /icon/],
    [[...extensions, app({}, { hasPrivacyList: false })], /privacy list/],
  ];
  for (const [parts, line] of wrong) assert.match(problemsOf(parts, asked).join("\n"), line);
});

const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
const key = { keyId: "KEY", issuer: "issuer", pem };

test("the token is one that Apple can check", () => {
  const [header, claims, signature] = signedToken(key, 100).split(".");
  const how = { key: publicKey, dsaEncoding: "ieee-p1363" };
  const signed = Buffer.from(`${header}.${claims}`);
  assert.ok(crypto.verify("sha256", signed, how, Buffer.from(signature, "base64url")));
  assert.deepEqual(JSON.parse(Buffer.from(claims, "base64url")), {
    iss: "issuer",
    iat: 100,
    exp: 700,
    aud: "appstoreconnect-v1",
  });
});

const answering = (data, status = 200) => ({
  request: async () => new Response(JSON.stringify({ data }), { status }),
});
const builds = (...versions) => versions.map((version) => ({ attributes: { version } }));

test("the next build number is above every one that was used", async () => {
  assert.equal(await connect(key, answering([])).nextBuild("1"), 1);
  assert.equal(await connect(key, answering(builds("3", "12", "1.2"))).nextBuild("1"), 13);
});

test("only the app itself counts, and a missing one says what to do", async () => {
  const other = { id: "1", attributes: { bundleId: `${APP}.dev` } };
  const own = { id: "2", attributes: { bundleId: APP } };
  assert.equal(await connect(key, answering([other, own])).appId(APP), "2");
  await assert.rejects(connect(key, answering([other])).appId(APP), /Make it there once/);
  await assert.rejects(connect(key, answering([], 401)).appId(APP), /does not accept this key/);
});

test("the identifiers of a missing app and its parts are each registered once", async () => {
  const seen = [];
  const apple = (ids) =>
    connect(key, {
      request: async (address, { method = "GET", body }) => {
        const [where] = address.split("/v1/")[1].split("?");
        seen.push(`${method} ${where}`);
        if (body) seen.push(JSON.parse(body).data.attributes.identifier);
        const known = ids.map((identifier) => ({ attributes: { identifier } }));
        return new Response(JSON.stringify({ data: where === "bundleIds" ? known : [] }));
      },
    });
  await assert.rejects(apple([`${APP}.widgets`]).appId(APP, "App"), /Make it there once/);
  const made = (id) => ["POST bundleIds", id];
  const asked = ["GET apps", "GET bundleIds"];
  assert.deepEqual(seen.splice(0), [...asked, ...made(APP), ...made(`${APP}.sharing`)]);
  const all = [APP, `${APP}.sharing`, `${APP}.widgets`];
  await assert.rejects(apple(all).appId(APP, "App"), /Make it there once/);
  assert.deepEqual(seen, ["GET apps", "GET bundleIds"]);
});

test("the archive is the newest one of a commit on main, whatever else was built since", () => {
  const made = (id, day, expired = false, from = 1) => ({
    expired,
    created_at: `2026-01-${day}T00:00:00Z`,
    workflow_run: { id, head_sha: `sha${id}`, repository_id: 1, head_repository_id: from },
  });
  const all = [made(1, "01"), made(2, "02"), made(3, "03", false, 2), made(4, "04", true)];
  const isOurs = (sha) => sha !== "sha5";
  assert.deepEqual(newestRun([...all, made(5, "05")], isOurs), { id: 2, headSha: "sha2" });
  assert.throws(() => newestRun([made(5, "05")], isOurs), /no iPhone archive/);
});

test("an upload that Apple refuses is an error", async () => {
  const state = (processingState) => answering([{ attributes: { processingState } }]);
  await connect(key, state("VALID")).untilReady("1", 7);
  await assert.rejects(connect(key, state("INVALID")).untilReady("1", 7), /refused build 7/);
});

const rights = (more) => `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
<key>com.apple.security.application-groups</key><array><string>group.${APP}</string></array>
${more}</dict></plist>`;

/** A signed bundle around a program of the system's, as in an archive. */
function makeBundle(folder, id, more) {
  fs.mkdirSync(folder, { recursive: true });
  fs.copyFileSync("/usr/bin/true", path.join(folder, "run"));
  const values = {
    CFBundleIdentifier: id,
    CFBundleExecutable: "run",
    CFBundleShortVersionString: "1.0",
    CFBundleVersion: "1",
    CFBundleIcons: {},
    ITSAppUsesNonExemptEncryption: false,
  };
  const info = path.join(folder, "Info.plist");
  execFileSync("plutil", ["-convert", "xml1", "-o", info, "-"], { input: JSON.stringify(values) });
  fs.writeFileSync(path.join(folder, "PrivacyInfo.xcprivacy"), "");
  return () => bundles.signAdHoc(folder, rights(more));
}

test(
  "an archive gets the team and the build number",
  { skip: process.platform !== "darwin" },
  () => {
    const archive = fs.mkdtempSync(path.join(os.tmpdir(), "fork-archive-"));
    try {
      const main = path.join(archive, "Products/Applications/App.app");
      const signs = [
        ...["sharing", "widgets"].map((name) =>
          makeBundle(path.join(main, `PlugIns/${name}.appex`), `${APP}.${name}`, ""),
        ),
        makeBundle(
          main,
          APP,
          `<key>aps-environment</key><string>production</string>
         <key>keychain-access-groups</key><array><string>${NO_TEAM}.${APP}</string></array>`,
        ),
      ];
      for (const sign of signs) sign();
      const about = path.join(archive, "Info.plist");
      const properties = { ApplicationProperties: { Team: NO_TEAM, CFBundleVersion: "1" } };
      const xml = ["-convert", "xml1", "-o", about, "-"];
      execFileSync("plutil", xml, { input: JSON.stringify(properties) });

      assert.equal(prepare(archive, { bundleId: APP, team: TEAM, build: 9 }), "1.0");
      const [, , whole] = bundles.bundlesIn(archive).map(bundles.describe);
      assert.deepEqual(whole.rights["keychain-access-groups"], [`${TEAM}.${APP}`]);
      assert.equal(whole.build, "9");
      assert.equal(bundles.plistValue(about, "ApplicationProperties.Team"), TEAM);
      execFileSync("codesign", ["--verify", "--deep", "--strict", main], { stdio: "pipe" });
    } finally {
      fs.rmSync(archive, { recursive: true, force: true });
    }
  },
);
