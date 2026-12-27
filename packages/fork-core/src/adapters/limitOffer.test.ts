import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ServerConfig, ServerProvider } from "@t3tools/contracts/server";
import { DEFAULT_SERVER_SETTINGS, ServerSettings } from "@t3tools/contracts/settings";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { limitOffer } from "./limitOffer.ts";

const readSettings = Schema.decodeSync(ServerSettings);

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 0, 1);
const iso = (hours: number) => DateTime.formatIso(DateTime.makeUnsafe(NOW + hours * HOUR));

const account = (instanceId: string, driver: string, usedPercent: number, hours: number) =>
  ({
    instanceId,
    driver,
    displayName: instanceId,
    enabled: true,
    installed: true,
    auth: { status: "authenticated" },
    models: [{ slug: `${driver}-big-5`, name: `${driver}-big-5`, isDefault: true }],
    usageLimits: {
      checkedAt: iso(0),
      windows: [
        { id: "seven_day", kind: "weekly", label: "Weekly", usedPercent, resetsAt: iso(hours) },
      ],
    },
  }) as unknown as ServerProvider;

const work = account("claudeAgent", "claudeAgent", 60, 40);
const home = account("home", "claudeAgent", 100, 20);
const codex = account("codex", "codex", 10, 90);

/** The thread stopped on the first account, whose reading is older than the stop. */
const stopped = {
  id: "thread",
  projectId: "project",
  modelSelection: { instanceId: "claudeAgent", model: "claudeAgent-big-5" },
  interactionMode: "default",
  settledOverride: null,
  archivedAt: null,
  latestRun: { runId: "run" },
  runtime: { status: "failed", lastErrorClass: "usage_limit", usageLimitResetAt: iso(40) },
  source: { pendingRuntimeRequest: null },
} as unknown as EnvironmentThreadShell;

const offer = (
  providers: ReadonlyArray<ServerProvider>,
  switchProvidersAtLimit = DEFAULT_SERVER_SETTINGS.switchProvidersAtLimit,
  thread = stopped,
) => {
  const settings = {
    ...DEFAULT_SERVER_SETTINGS,
    switchProvidersAtLimit,
    providerInstances: { home: { driver: "claudeAgent", enabled: true } },
  };
  const config = { providers, settings } as unknown as ServerConfig;
  return limitOffer({ thread, config, now: NOW });
};

it("waits by default, says so with the first reset, and offers another company's model", () => {
  expect(offer([work, home, codex])).toEqual({
    company: "Claude",
    accounts: 2,
    firstBackAt: NOW + 20 * HOUR,
    next: "Codex Big 5",
    move: { runId: "run", selection: { instanceId: "codex", model: "codex-big-5" } },
  });
});

it("stays until the thread really goes on, whatever the switches and the readings say", () => {
  const spare = { ...home, usageLimits: codex.usageLimits! };
  const running = { ...stopped, runtime: { ...stopped.runtime!, status: "running" as const } };
  for (const isOn of [true, false]) {
    // The server may know that the spare is used up, or that others are on their way to it.
    expect(offer([work, spare, codex], isOn)).toMatchObject({
      company: "claudeAgent",
      accounts: 1,
      next: "home",
      move: { selection: { instanceId: "home", model: "claudeAgent-big-5" } },
    });
    expect(offer([work, home, codex], isOn)?.next).toBe("Codex Big 5");
    expect(offer([work, spare, codex], isOn, running)).toBeNull();
  }
});

it("tells it also when nothing else has room, whatever the switch says", () => {
  const full = account("codex", "codex", 100, 5);
  for (const isOn of [true, false])
    expect(offer([work, home, full], isOn)).toMatchObject({ accounts: 2, next: null, move: null });
});

it("is gone once the thread runs, is settled or its limit has refilled", () => {
  const all = [work, home, codex];
  const runtime = stopped.runtime!;
  expect(offer(all, false, { ...stopped, settledOverride: "settled" })).toBeNull();
  expect(offer(all, false, { ...stopped, runtime: { ...runtime, status: "running" } })).toBeNull();
  const refilled = { ...runtime, usageLimitResetAt: iso(-1) };
  expect(offer(all, false, { ...stopped, runtime: refilled })).toBeNull();
});

it("offers only an agent that can plan to a thread that plans", () => {
  const planning = { ...stopped, interactionMode: "plan" as const };
  const cannot = { ...codex, showInteractionModeToggle: false };
  expect(offer([work, cannot], false, planning)?.move).toBeNull();
});

it("leaves other companies off until a person turns them on, and keeps what is stored", () => {
  const read = (stored: typeof ServerSettings.Encoded) =>
    readSettings(stored).switchProvidersAtLimit;
  expect(read({})).toBe(false);
  expect(read({ switchProvidersAtLimit: true })).toBe(true);
  expect(read({ switchProvidersAtLimit: false })).toBe(false);
  expect(DEFAULT_SERVER_SETTINGS.switchAccountsAtLimit).toBe(true);
});

it("offers another company while a spare account cannot take the thread", () => {
  const spare = { ...home, usageLimits: codex.usageLimits!, models: codex.models };
  expect(offer([work, spare, codex])).toMatchObject({
    company: "claudeAgent",
    accounts: 1,
    firstBackAt: NOW + 40 * HOUR,
    move: { selection: { instanceId: "codex" } },
  });
});
