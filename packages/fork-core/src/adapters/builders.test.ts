import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerConfig } from "@t3tools/contracts/server";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import { expect, it } from "vite-plus/test";

import { buildLabel } from "../planBuild.ts";
import {
  type Builders,
  builderGroups,
  builderOf,
  buildersIn,
  pickedEffort,
  pickedModel,
} from "./builders.ts";

const pick = (account: string, model: string, effort?: string): ModelSelection => ({
  instanceId: ProviderInstanceId.make(account),
  model,
  ...(effort === undefined ? {} : { options: [{ id: "effort", value: effort }] }),
});
const LEVELS = ["low", "medium", "high"].map((id) => ({
  id,
  label: id.toUpperCase(),
  ...(id === "medium" ? { isDefault: true } : {}),
}));
const capabilities = {
  optionDescriptors: [
    { id: "contextWindow", label: "Context", type: "select", options: LEVELS },
    { id: "effort", label: "Effort", type: "select", options: LEVELS },
  ],
};
const provider = (instanceId: string, some: object = {}) => ({
  instanceId,
  driver: "claudeAgent",
  displayName: instanceId,
  enabled: true,
  installed: true,
  auth: { status: "authenticated" },
  models: [
    { slug: "maker-big-5", name: "maker-big-5", capabilities },
    { slug: "maker-quick-5-6", name: "maker-quick-5-6", capabilities },
    { slug: "maker-plain-1", name: "maker-plain-1", capabilities: {} },
    { slug: "maker-old-3", name: "maker-old-3", isLegacy: true },
  ],
  ...some,
});
// Only what these functions read; the rest of the server's answer is long.
const configWith = (planBuilder: ModelSelection | null, projectSettingsOverrides = {}) =>
  ({
    providers: [
      provider("work"),
      provider("home"),
      provider("out", { auth: { status: "unauthenticated" } }),
    ],
    environment: { capabilities: { planBuild: true } },
    settings: {
      providerModelPreferences: { home: { hiddenModels: ["maker-big-5"] } },
      planBuilder,
      providerInstances: Object.fromEntries(
        ["work", "home", "out"].map((id) => [id, { driver: "claudeAgent" }]),
      ),
      projectSettingsOverrides,
    },
  }) as unknown as ServerConfig;
const HERE = ProjectId.make("door");
const thread = (modelSelection: ModelSelection) =>
  ({
    thread: { id: ThreadId.make("here"), projectId: HERE, modelSelection },
    plans: [],
    turnItems: [],
    messages: [],
    runs: [],
    providerSessions: [],
    providerThreads: [],
  }) as unknown as ThreadStructure;
const PLANNER = pick("work", "maker-big-5", "low");
const known = { config: configWith(null), thread: thread(PLANNER), projectId: HERE, now: 0 };
const remembering = (
  planBuilder: ModelSelection | null,
  planner = PLANNER,
  picked: ModelSelection | null = null,
): Builders =>
  buildersIn({ config: configWith(planBuilder), thread: thread(planner), picked, now: 0 });
const words = ({ usual, planner }: Builders) => buildLabel(usual, planner);

it("offers the models that can build now, by account", () => {
  const groups = builderGroups(known);
  expect(
    groups.map(({ account, builders }) => [account, builders.map(({ label }) => label)]),
  ).toEqual([
    ["work", ["Maker Big 5", "Maker Quick 5.6", "Maker Plain 1"]],
    ["home", ["Maker Quick 5.6", "Maker Plain 1"]],
  ]);
});

it("keeps a remembered model that is gone, but not as ready", () => {
  const gone = builderOf({ ...known, selection: pick("work", "maker-gone-4") });
  expect(gone).toMatchObject({ label: "Maker Gone 4", ready: false, effort: null, asked: null });
});

it("lets the planner build with the effort it planned with", () => {
  const { usual } = remembering(null);
  expect(usual.selection).toEqual(PLANNER);
  expect(usual.effort).toMatchObject({ option: "effort", chosen: "low", usual: "low" });
  expect(words(remembering(null))).toBe("Build");
});

it("gives the planner another effort for building, and leaves its other settings", () => {
  const saved = pickedEffort(remembering(null), "high");
  expect(saved).toEqual(pick("work", "maker-big-5", "high"));
  const context = { id: "contextWindow", value: "high" };
  const planner = { ...PLANNER, options: [context, ...(PLANNER.options ?? [])] };
  const builders = remembering(saved, planner);
  expect(builders.usual.key).toBe(builders.planner.key);
  expect(builders.usual.selection.options).toEqual([context, { id: "effort", value: "high" }]);
  expect(words(builders)).toBe("Build (HIGH)");
  // Its own effort again is no choice, so the next plan may bring another one.
  expect(pickedEffort(builders, "low")).toEqual(pick("work", "maker-big-5"));
});

it("remembers the effort of another model, and forgets it with the model", () => {
  const quick = remembering(pick("home", "maker-quick-5-6"));
  expect(quick.usual.effort).toMatchObject({ chosen: "medium", usual: "medium" });
  expect(words(quick)).toBe("Build with Maker Quick 5.6");
  const saved = pickedEffort(quick, "high");
  const builders = remembering(saved);
  expect(builders.usual.selection).toEqual(pick("home", "maker-quick-5-6", "high"));
  expect(words(builders)).toBe("Build with Maker Quick 5.6 (HIGH)");
  expect(pickedModel(builders, builders.groups[1]!.builders[0]!)).toEqual(saved);
  expect(pickedModel(builders, builders.planner)).toEqual(pick("work", "maker-big-5"));
});

it("replaces what was remembered whole, so an effort goes when its choice does", () => {
  const high = pick("home", "maker-quick-5-6", "high");
  const before = { ...DEFAULT_SERVER_SETTINGS, planBuilder: high, planPlanner: high };
  const patch = { planBuilder: pickedEffort(remembering(high), "medium"), planPlanner: PLANNER };
  expect(applyServerSettingsPatch(before, patch)).toMatchObject(patch);
  expect(applyServerSettingsPatch(before, patch).planBuilder).not.toHaveProperty("options");
  expect(applyServerSettingsPatch(before, {})).toMatchObject({ planBuilder: high });
});

it("builds with what was just picked, before the server has saved it", () => {
  const picked = pick("work", "maker-quick-5-6");
  const before = pick("home", "maker-quick-5-6");
  expect(remembering(before, PLANNER, picked).usual.selection).toEqual(picked);
});

it("does not build with an account that is off in this project", () => {
  const saved = pick("home", "maker-quick-5-6");
  const off = { [HERE]: { providerInstances: { home: { enabled: false } } } };
  const builders = buildersIn({
    picked: null,
    config: configWith(saved, off),
    thread: thread(PLANNER),
    now: 0,
  });
  expect(words(builders)).toBe("Build");
  expect(builders.groups.map(({ account }) => account)).toEqual(["work"]);
  // The choice is kept for the other projects.
  expect(words(remembering(saved))).toBe("Build with Maker Quick 5.6");
});

it("offers no effort for a model without that choice", () => {
  const plain = remembering(pick("home", "maker-plain-1"));
  expect(plain.usual.effort).toBeNull();
  expect(pickedEffort(plain, "high")).toEqual(pick("home", "maker-plain-1"));
});

it("builds nothing on a Mac that would do it in steps", () => {
  expect(remembering(null).needsUpdate).toBe(false);
  const config = { ...configWith(null), environment: { capabilities: {} } } as ServerConfig;
  const builders = buildersIn({ config, thread: thread(PLANNER), picked: null, now: 0 });
  expect(builders.needsUpdate).toBe(true);
});
