import { describe, expect, it } from "vite-plus/test";
import { accountRows, accountTable, type AccountWindow, noticeWords, until } from "./limits.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const HOUR = 3_600_000;
const window = (label: string, usedPercent: number, hours: number | null): AccountWindow => ({
  label,
  kind: label === "Week" ? "weekly" : label === "5 hours" ? "session" : "other",
  usedPercent,
  resetsAt: hours === null ? null : NOW + hours * HOUR,
});
const row = (...windows: AccountWindow[]) =>
  accountRows([{ key: "a", driver: "alpha", name: "Work", windows }], NOW)[0];

describe("accountRows", () => {
  it("shows the limit that leaves the least", () => {
    expect(row(window("5 hours", 20, 2), window("Week", 70, 50))).toMatchObject({
      leftPercent: 30,
      state: "fine",
      tightest: { label: "Week" },
    });
  });

  it("is back only when every limit that blocks it has refilled", () => {
    const both = row(window("5 hours", 100, 2), window("Week", 100, 50));
    expect(both).toMatchObject({ state: "usedUp", backAt: NOW + 50 * HOUR });
    expect(row(window("Month", 100, null))).toMatchObject({ state: "usedUp", backAt: null });
  });

  it("counts a limit that has refilled since it was read as full", () => {
    expect(row(window("5 hours", 100, -1), window("Week", 90, 50))).toMatchObject({
      leftPercent: 10,
      state: "low",
      tightest: { label: "Week" },
    });
  });

  it("leaves out an account that reports no limits", () => {
    expect(row()).toBeUndefined();
  });
});

it.each([
  [0.01, "1 min"],
  [0.5, "30 min"],
  [3.4, "3 h"],
  [26, "1 day"],
  [60, "3 days"],
])("%s hours reads as %s", (hours, text) => {
  expect(until(NOW + hours * HOUR, NOW)).toBe(text);
});

describe("accountTable", () => {
  const account = (key: string, ...windows: AccountWindow[]) => ({
    key,
    driver: "alpha",
    name: key,
    windows,
  });

  it("gives each limit its own place, always as what is left", () => {
    const [work] = accountTable(
      [account("work", window("5 hours", 20, 2), window("Week", 70, 50), window("Month", 10, 300))],
      NOW,
    );
    expect(work).toMatchObject({
      session: { leftPercent: 80, refillsAt: NOW + 2 * HOUR },
      week: { leftPercent: 30, refillsAt: NOW + 50 * HOUR },
      others: [{ label: "Month", leftPercent: 90 }],
    });
  });

  it("puts used-up accounts last and leaves unknown limits empty", () => {
    const table = accountTable(
      [account("out", window("Week", 100, 5)), account("room", window("5 hours", 0, null))],
      NOW,
    );
    expect(table.map(({ key }) => key)).toEqual(["room", "out"]);
    expect(table[0]).toMatchObject({ week: null, session: { leftPercent: 100, refillsAt: null } });
  });
});

it("says that every account is at its limit, when the first is back, and what goes on", () => {
  const notice = { company: "Alpha", accounts: 3, firstBackAt: NOW + HOUR, model: "Beta 5" };
  const all = noticeWords(notice, NOW);
  expect(all.title).toBe("All 3 Alpha accounts are at their limit");
  expect(all.detail).toMatch(/^The first one resets .*\d/);
  expect(all.action).toBe("Continue with Beta 5");
  expect(noticeWords({ ...notice, accounts: 1, firstBackAt: null, model: null }, NOW)).toEqual({
    title: "Alpha is at its limit",
    detail: "It did not say when it resets",
    action: null,
  });
});

it("is not used up while a little is left", () => {
  expect(row(window("Week", 99.6, 50))).toMatchObject({ leftPercent: 1, state: "low" });
  expect(row(window("Week", 100, 50))).toMatchObject({ leftPercent: 0, state: "usedUp" });
});

it("has nothing left now while the week is used up", () => {
  const windows = [window("5 hours", 20, 2), window("Week", 100, 50)];
  const [cells] = accountTable([{ key: "a", driver: "alpha", name: "Work", windows }], NOW);
  expect(cells?.session).toEqual({ leftPercent: 0, refillsAt: NOW + 50 * HOUR });
});
