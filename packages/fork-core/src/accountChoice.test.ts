import { assert, describe, it } from "vite-plus/test";
import { type Account, chooseAccount, emptiedKey, leftPercent, standIn } from "./accountChoice.ts";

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

describe("standIn", () => {
  const soon = account("soon", { windows: [weekly(83, 24)] });
  const later = account("later", { windows: [weekly(1, 150)] });
  const between = account("between", { windows: [weekly(27, 90)] });
  const usedUp = (id: string, hours: number) => account(id, { windows: [weekly(97, hours)] });
  const paid = account("paid", { windows: [] });
  const pick = (accounts: ReadonlyArray<Account>, current: string | null, isWorking = false) =>
    standIn({ accounts, current, isWorking, emptied: new Map(), now: NOW })?.id;

  it.each([
    ["the one that refills soonest", [later, between, soon], null, "soon"],
    [
      "the next soonest once that is used up",
      [later, between, usedUp("soon", 24)],
      null,
      "between",
    ],
    ["the thread's own while it has room", [soon, later], "later", "later"],
    ["another when the thread's own is used up", [usedUp("own", 3), later], "own", "later"],
    ["the one that is back first when none has room", [usedUp("a", 9), usedUp("b", 2)], null, "b"],
    ["one with limits before one paid per use", [paid, usedUp("a", 9)], null, "a"],
    ["one paid per use when it is the only one", [paid], null, "paid"],
    ["one with room before the thread's own that is paid per use", [paid, soon], "paid", "soon"],
    ["the thread's own paid per use before a refill", [usedUp("a", 9), paid], "paid", "paid"],
  ] as const)("takes %s", (_, accounts, current, chosen) => {
    assert.equal(pick(accounts, current), chosen);
  });

  it("leaves out an account that just stopped a thread, whatever its last reading says", () => {
    const emptied = new Map([[emptiedKey("soon", "model-a"), inHours(24)]]);
    const at = (now: number) =>
      standIn({ accounts: [soon, later], current: "soon", isWorking: false, emptied, now })?.id;
    assert.equal(at(NOW), "later");
    assert.equal(at(inHours(25)), "soon");
  });

  it("stays on the account of an agent that is working", () => {
    assert.equal(pick([usedUp("own", 3), later], "own", true), "own");
  });

  it("leaves out an account that is signed out", () => {
    assert.equal(pick([{ ...soon, ready: false }, later], null), "later");
    assert.isUndefined(pick([{ ...soon, ready: false }], "soon", true));
  });
});
