import { assert, describe, it } from "@effect/vitest";
import { type Account, chooseAccount, emptiedKey, leftPercent } from "./contract.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const HOUR = 60 * 60 * 1000;
const inHours = (hours: number) => NOW + hours * HOUR;

const weekly = (usedPercent: number, hours: number) => ({
  usedPercent,
  resetsAt: inHours(hours),
  minutes: 7 * 24 * 60,
});
const session = (usedPercent: number, hours: number) => ({
  usedPercent,
  resetsAt: inHours(hours),
  minutes: 300,
});

const account = (id: string, changes: Partial<Account> = {}): Account => ({
  id,
  label: id,
  vendor: "alpha",
  model: "model-a",
  ready: true,
  takesFromSameVendor: true,
  windows: [session(10, 3), weekly(10, 72)],
  ...changes,
});

const empty = account("empty", { windows: [session(100, 2)] });
const choose = (
  accounts: ReadonlyArray<Account>,
  changes: Partial<Parameters<typeof chooseAccount>[0]> = {},
) =>
  chooseAccount({
    current: "empty",
    accounts: [empty, ...accounts],
    preferences: { sameVendor: true, otherVendors: true },
    emptied: new Map(),
    now: NOW,
    ...changes,
  })?.id ?? null;

describe("chooseAccount", () => {
  it("stays with the vendor, so the model stays, even when another vendor has more left", () => {
    const other = account("other", { vendor: "beta", windows: [weekly(0, 1)] });
    assert.equal(choose([other, account("same", { windows: [weekly(80, 100)] })]), "same");
  });

  it("uses what would be lost first: the longest limit that refills soonest", () => {
    const later = account("later", { windows: [session(0, 1), weekly(5, 100)] });
    const sooner = account("sooner", { windows: [session(0, 4), weekly(60, 10)] });
    assert.equal(choose([later, sooner]), "sooner");
  });

  it("then takes the one with the most left", () => {
    const less = account("less", { windows: [weekly(50, 10)] });
    const more = account("more", { windows: [weekly(20, 10)] });
    assert.equal(choose([less, more]), "more");
  });

  it.each([
    ["almost empty", { windows: [weekly(95, 10)] }],
    ["empty in one limit only", { windows: [session(0, 1), weekly(100, 10)] }],
    ["signed out", { ready: false }],
    ["paid per use, so without limits", { windows: [] }],
    ["of a vendor that does not share", { takesFromSameVendor: false }],
  ] as const)("waits rather than take an account that is %s", (_, changes) => {
    assert.isNull(choose([account("candidate", changes)]));
  });

  it("counts a limit whose refill time has passed as full again", () => {
    const refilled = account("refilled", { windows: [session(100, -1), weekly(30, 20)] });
    assert.equal(leftPercent(refilled, NOW), 70);
    assert.equal(choose([refilled]), "refilled");
  });

  it("does not go back to an account that stopped a thread, whatever its last reading says", () => {
    const stale = account("stale");
    const emptied = new Map([[emptiedKey("stale", "model-a"), inHours(1)]]);
    assert.isNull(choose([stale], { emptied }));
    assert.equal(choose([stale], { emptied, now: inHours(2) }), "stale");
  });

  it("follows each switch", () => {
    const same = account("same");
    const other = account("other", { vendor: "beta" });
    const with_ = (sameVendor: boolean, otherVendors: boolean) =>
      choose([same, other], { preferences: { sameVendor, otherVendors } });
    assert.equal(with_(false, true), "other");
    assert.equal(with_(true, false), "same");
    assert.isNull(with_(false, false));
  });
});
