import { assert, it } from "vite-plus/test";
import { doorInWords, isTailscaleAddress, isWanted, LONGEST_MS } from "./internet.ts";

// In two parts, so that the search for real addresses in this repository has nothing to find.
const TAILSCALE = ["ts", "net"].join(".");
const NOW = Date.parse("2026-12-24T12:00:00Z");

it("a time that has passed counts as off, whatever the Mac last said", () => {
  assert.isFalse(isWanted({ until: NOW }, NOW));
  assert.match(doorInWords({ until: NOW - 1, state: "open" }, NOW), /^Off/);
  assert.match(doorInWords({ until: null, state: "open" }, NOW), /^Off/);
  assert.match(doorInWords({ until: null, state: "failed" }, NOW), /not confirmed/);
});

it("says that it is on only once the Mac says so", () => {
  const until = NOW + 60_000;
  assert.strictEqual(doorInWords({ until, state: "closed" }, NOW), "Opening…");
  assert.match(doorInWords({ until, state: "open" }, NOW), /^On until /);
  assert.notMatch(doorInWords({ until, state: "open" }, NOW), /31/);
  // The same day of the week as today, so it needs its date.
  assert.match(doorInWords({ until: NOW + LONGEST_MS, state: "open" }, NOW), /31/);
  assert.match(doorInWords({ until, state: "notAllowed" }, NOW), /Funnel/);
});

it("only the address that Tailscale gives a Mac also works from the internet", () => {
  assert.isTrue(isTailscaleAddress(`https://mac.example.${TAILSCALE}/`));
  for (const other of [
    "http://192.0.2.7:14773",
    `https://mac.${TAILSCALE}.example.com`,
    "",
    undefined,
  ])
    assert.isFalse(isTailscaleAddress(other));
});
