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
function antigravity(...limits: ReadonlyArray<Limit | null>) {
  const windows = limits.flatMap((limit, index) =>
    limit === null
      ? []
      : {
          id: IDS[index],
          kind: index < 2 ? "session" : "weekly",
          label: IDS[index],
          usedPercent: limit[0],
          resetsAt: iso(NOW + limit[1] * HOUR),
        },
  );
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
  const rows = accountTable(limitedAccounts(new Map([[EnvironmentId.make("mac"), mac]])), NOW);
  return rows.map(({ name, session, week, state, backAt }) => ({
    name,
    left: [session?.leftPercent, week?.leftPercent],
    state,
    backIn: backAt === null ? null : (backAt - NOW) / HOUR,
  }));
}

it("shows Antigravity's own models, not the other companies' it offers", () => {
  // Gemini is out for the week, and its short limit does not count until then.
  expect(antigravity(null, [0, 5], [100, 70], [0, 168])).toEqual([
    { name: "Antigravity", left: [undefined, 0], state: "usedUp", backIn: 70 },
  ]);
  expect(antigravity([1, 3], [100, 5], [40, 70], [100, 168])).toEqual([
    { name: "Antigravity", left: [99, 60], state: "fine", backIn: null },
  ]);
});

it("is back when every limit of its own models has refilled", () => {
  const backIn = (...limits: ReadonlyArray<Limit | null>) =>
    antigravity(...limits).map((row) => row.backIn);
  expect(backIn([100, 3], [100, 2], [100, 60], [100, 90])).toEqual([60]);
  // This limit has refilled since the account was read.
  expect(backIn([100, -1], [100, 3], [10, 60], [10, 50])).toEqual([null]);
});

it("shows the other models when an account has nothing else", () => {
  expect(antigravity(null, [20, 3], null, [10, 60])).toEqual([
    { name: "Antigravity", left: [80, 90], state: "fine", backIn: null },
  ]);
});
