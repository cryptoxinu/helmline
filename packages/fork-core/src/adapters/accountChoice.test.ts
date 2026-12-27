import { assert, it } from "vite-plus/test";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { ANY_ACCOUNT, DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";
import { offers, toAccounts } from "./accountChoice.ts";
import { ACCOUNT_SWITCH_DETAIL } from "./vendors.ts";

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

it("takes Auto as the fallback of a default that is used up, for agents and workflows", () => {
  const full = provider("codex", { weekly: 100 });
  const spent = { ...provider("claudeAgent", { seven_day: 100 }) };
  const open = {
    ...provider("claudeAgent", { seven_day: 10 }),
    instanceId: ProviderInstanceId.make("second"),
  };
  const auto = {
    instanceId: ProviderInstanceId.make(`claudeAgent${ANY_ACCOUNT}`),
    model: "claude-one",
  };
  const choose = (...providers: ReadonlyArray<ServerProvider>) =>
    resolveNewThreadModelSelection({
      defaultSelection: { instanceId: full.instanceId, model: "claude-one" },
      fallbackSelection: auto,
      providers,
      now: 0,
    }).selection?.instanceId;
  const signedOut = { ...open, auth: { status: "unauthenticated" as const } };
  assert.equal(choose(full, spent, open), auto.instanceId);
  assert.equal(choose(full, signedOut, { ...open, models: [] }, open), auto.instanceId);
  assert.equal(choose(full, signedOut), full.instanceId);
  assert.equal(choose(full, spent), full.instanceId);
});

it("does not take the saved fallback for proof that an account offers the model", () => {
  const candidate = provider("claudeAgent", { five_hour: 10 });
  const thread = { instanceId: candidate.instanceId, model: "claude-unknown" };
  const settings = { ...DEFAULT_SERVER_SETTINGS, fallbackModelSelection: thread };
  const [saved] = toAccounts({ providers: [candidate], settings, projectId: null, thread });
  assert.isFalse(saved!.takesFromSameVendor);
  assert.isTrue(offers(candidate, "claude-one"));
  assert.isFalse(offers(candidate, "claude-unknown"));
});

it("says which companies' accounts take over by themselves", () => {
  assert.include(ACCOUNT_SWITCH_DETAIL, "When a Claude or Codex account runs out");
});
