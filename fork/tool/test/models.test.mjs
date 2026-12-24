import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import { test } from "node:test";
import { latest, newer } from "../models.mjs";

const list = (more = {}) => ({
  version: 1,
  updatedAt: "2026-02-01T00:00:00Z",
  currentModels: {},
  providers: { agent: { profiles: {}, models: [{ slug: "one", name: "One", status: "current" }] } },
  ...more,
});
const text = (more) => JSON.stringify(list(more));

test("takes a list that is newer than ours, and only that", () => {
  assert.equal(newer(text(), { updatedAt: "2026-01-31T00:00:00Z" }), list().updatedAt);
  assert.equal(newer(text(), undefined), list().updatedAt);
  assert.equal(newer(text(), list()), undefined);
  assert.equal(newer(text(), { updatedAt: "2026-02-02T00:00:00Z" }), undefined);
});

test("refuses what does not look like the list", () => {
  assert.throws(() => newer(text({ version: 2 })), /another form/);
  assert.throws(() => newer(text({ install: "x" })), /another form: 1 install/);
  assert.throws(() => newer(text({ providers: {} })), /no models/);
  assert.throws(() => newer(text({ updatedAt: "soon" })), /no date/);
  assert.throws(() => newer(" ".repeat(600_000)), /longer/);
});

test("keeps the text as it is", async () => {
  const fetch = async () => new Response(`${text()}\n`);
  assert.deepEqual(await latest(undefined, { fetch }), {
    date: list().updatedAt,
    text: `${text()}\n`,
  });
  assert.equal(await latest(list(), { fetch }), undefined);
});

test("says when the list cannot be read", async () => {
  const fetch = async () => new Response("", { status: 503 });
  await assert.rejects(latest(undefined, { fetch }), /answered 503/);
});

test("the app reads the file that we keep", () => {
  const root = new URL("../../../", import.meta.url);
  const app = fs.readFileSync(new URL("apps/server/src/provider/ModelManifest.ts", root), "utf8");
  assert.match(app, /raw\.githubusercontent\.com\/[^"]+\/main\/fork\/models\/models\.json"/);
  assert.match(app, /export const layer = Layer\.effect\(ModelManifest, make\);/);
  const ours = fs.readFileSync(new URL("fork/models/models.json", root), "utf8");
  assert.ok(newer(ours, undefined));
});
