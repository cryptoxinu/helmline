import { assert, describe, it } from "@effect/vitest";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as Effect from "effect/Effect";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import { vendorOfAuto, withAuto, withAutoEntries } from "./autoEntry.ts";

const account = (
  id: string,
  models: ReadonlyArray<string>,
  changes: Partial<ServerProvider> = {},
): ServerProvider => ({
  instanceId: ProviderInstanceId.make(id),
  driver: ProviderDriverKind.make("claudeAgent"),
  displayName: id,
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated", label: "Plan of one person" },
  checkedAt: "2026-01-01T00:00:00.000Z",
  models: models.map((slug) => ({ slug, name: slug, isCustom: false, capabilities: null })),
  slashCommands: [],
  skills: [],
  ...changes,
});

const first = account("claudeAgent", ["one", "two"]);
const second = account("second", ["two", "three"]);
const codex = account("codex", ["gpt"], { driver: ProviderDriverKind.make("codex") });
const idsOf = (list: ReadonlyArray<ServerProvider>) => list.map(({ instanceId }) => instanceId);

describe("the entry for all accounts of a vendor", () => {
  it("stands behind the accounts and offers what any of them does", () => {
    const list = withAutoEntries([first, second, codex]);
    const entry = list[2]!;
    assert.deepEqual(
      list.map(({ displayName }) => displayName),
      ["claudeAgent", "second", "Claude Auto", "codex"],
    );
    assert.equal(vendorOfAuto(entry.instanceId), "claudeAgent");
    assert.deepEqual(
      entry.models.map(({ slug }) => slug),
      ["one", "two", "three"],
    );
  });

  it("says nothing about the person behind one of them", () => {
    const entry = withAutoEntries([first, second])[2]!;
    assert.deepEqual(entry.auth, { status: "authenticated" });
    assert.isUndefined(entry.usageLimits);
  });

  it("speaks for the first account that works", () => {
    const broken = account("claudeAgent", ["one"], { status: "error" });
    assert.equal(withAutoEntries([broken, second])[2]!.status, "ready");
  });

  it.each([
    ["one account", [first, codex]],
    ["a second one that is off", [first, account("second", ["one"], { enabled: false })]],
    ["an account of that very name", [first, second, account("claudeAgent_any_account", ["one"])]],
  ])("is not there with %s", (_, list) => {
    assert.deepEqual(withAutoEntries(list), list);
  });

  it.effect("asks the real accounts when a client asks about the entry", () =>
    Effect.gen(function* () {
      const asked: Array<string> = [];
      const plain = yield* ProviderRegistry.ProviderRegistry;
      const registry = withAuto({
        ...plain,
        getProviders: Effect.succeed([first, second]),
        refreshInstance: (id) =>
          Effect.sync(() => {
            asked.push(id);
            return [first, second];
          }),
      });
      const [, , entry] = yield* registry.getProviders;
      const after = yield* registry.refreshInstance(entry!.instanceId);
      yield* registry.refreshInstance(second.instanceId);
      assert.deepEqual(asked, ["claudeAgent", "second", "second"]);
      assert.deepEqual(idsOf(after), idsOf([first, second, entry!]));
    }).pipe(Effect.provide(ProviderRegistry.layerEmpty)),
  );
});

describe("the skills and commands under the entry", () => {
  it("offers only the skills and commands that every account has", () => {
    const skill = (name: string) => ({ name, path: `/skills/${name}`, enabled: true });
    const at = (cwd: string, ...names: ReadonlyArray<string>) => ({
      cwd,
      checkedAt: "2026-01-01T00:00:00.000Z",
      slashCommands: names.map((name) => ({ name })),
      skills: names.map(skill),
    });
    const one = account("claudeAgent", ["one"], {
      skills: [skill("shared"), skill("own")],
      workspaceSnapshots: [at("/shop", "both", "mine"), at("/other", "alone")],
    });
    const two = account("second", ["one"], {
      skills: [skill("shared")],
      workspaceSnapshots: [at("/shop", "both")],
    });
    const entry = withAutoEntries([one, two])[2]!;
    assert.deepEqual(entry.skills, [skill("shared")]);
    assert.deepEqual(entry.workspaceSnapshots, [at("/shop", "both")]);
  });

  it("counts an account whose last look timed out, because a thread may land on it", () => {
    const skill = { name: "own", path: "/skills/own", enabled: true };
    const one = account("claudeAgent", ["one"], { skills: [skill] });
    const slow = account("second", ["one"], { status: "warning", auth: { status: "unknown" } });
    const broken = account("second", ["one"], { status: "error" });
    assert.deepEqual(withAutoEntries([one, slow])[2]!.skills, []);
    assert.deepEqual(withAutoEntries([one, broken])[2]!.skills, [skill]);
  });
});
