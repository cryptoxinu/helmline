import { describe, expect, it } from "vite-plus/test";
import { accountRows, type AccountWindow, until } from "./contract";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const HOUR = 3_600_000;
const window = (label: string, usedPercent: number, hours: number | null): AccountWindow => ({
  label,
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
