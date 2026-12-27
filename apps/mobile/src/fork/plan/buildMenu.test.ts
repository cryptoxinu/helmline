import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { buildWith } from "@t3tools/fork-core/planBuild";
import { expect, it } from "vite-plus/test";

import type { Builders } from "../adapters/plan";
import { buildMenu, pickedBuilder, pickedEffort } from "./buildMenu";

const builder = (model: string, chosen: string): Builders["planner"] => {
  const selection: ModelSelection = { instanceId: ProviderInstanceId.make("work"), model };
  const levels = ["low", "high"].map((id) => ({ id, label: id.toUpperCase() }));
  const effort = { option: "effort", levels, chosen, usual: "low" };
  const free = { ready: true, fitsThread: true, asked: null };
  return { key: model, label: model, account: "Work", selection, effort, ...free };
};
const planner = builder("big", "low");
const chosen = builder("quick", "high");
const how = { builder: chosen, planner, canStartClean: true };
const builders: Builders = {
  planner,
  usual: buildWith({ ...how, newThread: false }),
  elsewhere: buildWith({ ...how, newThread: true }),
  groups: [{ account: "Work", builders: [planner, chosen] }],
  choose: () => {},
  chooseEffort: () => {},
};

it("offers the effort of the chosen builder, below that builder", () => {
  const [who] = buildMenu(builders, true);
  expect(who?.subactions?.map(({ title }) => title)).toEqual([
    "big",
    "quick",
    "Effort: HIGH",
    "Work",
  ]);
  const levels = who?.subactions?.[2]?.subactions ?? [];
  expect(levels.map(({ title, subtitle, state }) => [title, subtitle, state])).toEqual([
    ["LOW", "Default", "off"],
    ["HIGH", undefined, "on"],
  ]);
  expect(levels.map(({ id }) => pickedEffort(id ?? ""))).toEqual(["low", "high"]);
  expect(pickedBuilder(levels[0]?.id ?? "", builders)).toBeNull();
  expect(pickedEffort("newThread")).toBeNull();
});

it("offers orchestration independently of the chosen builder and effort", () => {
  const action = buildMenu(builders, true).find(({ id }) => id === "orchestrate");
  expect(buildMenu(builders, false).find(({ id }) => id === "direct")?.title).toBe(
    "Build Directly",
  );
  expect(action?.title).toMatch(/Orchestrate/);
  expect(pickedBuilder("orchestrate", builders)).toBeNull();
  expect(pickedEffort("orchestrate")).toBeNull();
});
