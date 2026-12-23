import { assert, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { toAccounts } from "./accounts.ts";

const provider = (driver: string, windows: Record<string, number>): ServerProvider => ({
  instanceId: ProviderInstanceId.make(driver),
  driver: ProviderDriverKind.make(driver),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-01-01T00:00:00.000Z",
  models: [{ slug: "claude-one", name: "One", isCustom: false, capabilities: null }],
  slashCommands: [],
  skills: [],
  usageLimits: {
    checkedAt: "2026-01-01T00:00:00.000Z",
    windows: Object.entries(windows).map(([id, usedPercent]) => ({
      id,
      kind: "weekly",
      label: id,
      usedPercent,
    })),
  },
});

const accountFor = (candidate: ServerProvider, model = "claude-one") =>
  toAccounts({
    providers: [candidate],
    settings: DEFAULT_SERVER_SETTINGS,
    projectId: null,
    thread: { instanceId: ProviderInstanceId.make("other"), model },
  })[0]!;

it.each([
  ["extra spending beyond the plan", "claudeAgent", { five_hour: 10, monthly_spend: 100 }],
  ["another model's own allowance", "claudeAgent", { seven_day: 10, seven_day_two: 100 }],
  ["another family's pool", "antigravity", { "3p-weekly": 10, "gemini-weekly": 100 }],
])("leaves out %s", (_, driver, windows) => {
  const used = accountFor(provider(driver, windows)).windows.map(({ usedPercent }) => usedPercent);
  assert.deepEqual(used, [10]);
});

it("takes a thread from the same vendor only for the model it runs", () => {
  const candidate = provider("claudeAgent", { five_hour: 10 });
  assert.isTrue(accountFor(candidate).takesFromSameVendor);
  assert.isFalse(accountFor(candidate, "claude-unknown").takesFromSameVendor);
});
