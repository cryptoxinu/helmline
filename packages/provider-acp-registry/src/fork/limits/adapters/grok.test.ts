import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { grokDetails, grokLimits } from "./grok.ts";

const AT = "2026-12-31T02:00:00.000Z";
const billing = (usedPercent: number, type = "USAGE_PERIOD_TYPE_WEEKLY") => ({
  config: {
    creditUsagePercent: usedPercent,
    currentPeriod: { type, end: "2027-01-01T19:37:35.314+00:00" },
  },
  subscription_tier: "SuperGrok",
});

it("reads the week and when it refills", () => {
  expect(grokLimits(billing(51), AT).windows).toEqual([
    {
      id: "weekly",
      kind: "weekly",
      label: "Weekly",
      usedPercent: 51,
      resetsAt: "2027-01-01T19:37:35.314Z",
    },
  ]);
});

it("does not guess when the answer is not one it knows", () => {
  const noPercent = { config: { currentPeriod: billing(0).config.currentPeriod } };
  for (const answer of [undefined, {}, noPercent, billing(5, "SOMETHING_NEW")])
    expect(grokLimits(answer, AT)).toMatchObject({
      windows: [],
      unavailable: { reason: "probeFailed" },
    });
});

it.effect("asks Grok, and no other agent", () =>
  Effect.gen(function* () {
    const asked: Array<string> = [];
    const runtime = {
      request: (method: string) =>
        Effect.sync(() => {
          asked.push(method);
          return billing(20);
        }),
    };
    expect(yield* grokDetails(runtime, { _meta: {} })).toBeUndefined();
    expect(asked).toEqual([]);
    const details = yield* grokDetails(runtime, { _meta: { grokShell: true } });
    expect(details?.usageLimits.windows[0]?.usedPercent).toBe(20);
    expect(details?.iconUrl).toContain("grok-build");
    expect(asked).toEqual(["_x.ai/billing"]);
  }),
);
