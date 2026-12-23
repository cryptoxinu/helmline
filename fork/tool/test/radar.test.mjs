import * as assert from "node:assert/strict";
import { test } from "node:test";
import { collect, digest, plain } from "../radar.mjs";

const NOW = Date.parse("2026-01-20T00:00:00Z");
const release = (name, day, more = {}) => ({
  name,
  tag_name: name,
  html_url: `https://github.com/a/b/releases/tag/${name}`,
  published_at: `2026-01-${day}T00:00:00Z`,
  ...more,
});
const FEED = `<rss><channel><title>All</title>
<item><title><![CDATA[Agents & <b>tabs</b> @someone]]></title><link>https://c.example/new</link><pubDate>Mon, 19 Jan 2026 00:00:00 GMT</pubDate></item>
<item><title>Elsewhere</title><link>https://other.example/x</link><pubDate>Mon, 19 Jan 2026 00:00:00 GMT</pubDate></item>
</channel></rss>`;

const SOURCES = [
  { name: "Tool", github: "a/b" },
  { name: "Feed", feed: "https://c.example/rss" },
  { name: "Gone", github: "a/gone" },
];
const answers = (url) => {
  if (url.includes("gone")) return new Response("", { status: 404 });
  if (url.includes("rss")) return new Response(FEED);
  return Response.json([
    release("v2", 18),
    release("v3-preview", 19, { prerelease: true }),
    release("v1", "02"),
  ]);
};
const run = () => collect(SOURCES, { days: 7, now: NOW, fetch: async (url) => answers(url) });

test("the digest holds this week's finished releases and says what did not answer", async () => {
  const text = digest(await run());
  assert.match(text, /### Tool\n\n- 2026-01-18 \[v2\]/);
  assert.doesNotMatch(text, /v1|v3|Elsewhere/);
  assert.match(text, /\[Agents b tabs \/b someone\]\(https:\/\/c\.example\/new\)/);
  assert.match(text, /### Gone\n\n- could not be read: answered 404/);
});

test("a title is only words", () => {
  assert.equal(plain("a [link](x) `code` @team\u0007\n# b"), "a link (x) code team b");
  assert.equal(plain("x".repeat(500)).length, 100);
});

test("a week without news gives nothing to post", () => {
  assert.equal(digest([{ name: "Tool", news: [] }]), "");
});
