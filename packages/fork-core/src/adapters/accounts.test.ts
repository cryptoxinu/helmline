import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";

import { accountTable } from "../limits.ts";
import { limitedAccounts } from "./accounts.ts";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 0, 1);
const IDS = ["gemini-5h", "3p-5h", "gemini-weekly", "3p-weekly"];

const iso = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));

type Limit = readonly [usedPercent: number, hoursUntilFull: number];

/** Antigravity counts two groups of models apart, each with a short limit and a weekly one. */
function antigravity(...limits: ReadonlyArray<Limit>) {
  const windows = limits.map(([usedPercent, hours], index) => ({
    id: IDS[index],
    kind: index < 2 ? "session" : "weekly",
    label: IDS[index],
    usedPercent,
    resetsAt: iso(NOW + hours * HOUR),
  }));
  const provider = {
    instanceId: "antigravity",
    driver: "antigravity",
    enabled: true,
    installed: true,
    auth: { status: "authenticated" },
    models: [],
    usageLimits: { checkedAt: iso(NOW), windows },
  } as unknown as ServerProvider;
  const mac = {
    entry: { target: { label: "Mac" } },
    serverConfig: { providers: [provider] },
  };
  const [row] = accountTable(limitedAccounts(new Map([[EnvironmentId.make("mac"), mac]])), NOW);
  const { state, leftPercent, backAt } = row!;
  return { state, leftPercent, backIn: backAt === null ? null : (backAt - NOW) / HOUR };
}

it("calls an account used up when each group of its models is", () => {
  const usedUp = (backIn: number) => ({ state: "usedUp", leftPercent: 0, backIn });
  expect(antigravity([100, 3], [100, 2], [10, 60], [10, 50])).toEqual(usedUp(2));
  expect(antigravity([100, 3], [100, 2], [10, 60], [100, 50])).toEqual(usedUp(3));
  // It is back with the first group, not with the last limit.
  expect(antigravity([100, 3], [100, 2], [100, 60], [100, 50])).toEqual(usedUp(50));
});

it("has room while one group of its models works", () => {
  const room = (leftPercent: number) => ({ state: "fine", leftPercent, backIn: null });
  expect(antigravity([100, 3], [20, 2], [10, 60], [10, 50])).toEqual(room(80));
  // This limit has refilled since the account was read.
  expect(antigravity([100, 3], [100, -1], [10, 60], [10, 50])).toEqual(room(90));
});
