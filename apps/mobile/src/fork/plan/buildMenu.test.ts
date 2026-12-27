import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";

import type { Builders } from "../adapters/plan";
import { buildMenu, pickedBuilder, pickedEffort, stillOffered } from "./buildMenu";

const builder = (model: string, chosen: string): Builders["planner"] => {
  const selection: ModelSelection = { instanceId: ProviderInstanceId.make("work"), model };
  const levels = ["low", "high"].map((id) => ({ id, label: id.toUpperCase() }));
  const effort = { option: "effort", levels, chosen, usual: "low" };
  const free = { ready: true, asked: null };
  return { key: model, label: model, account: "Work", selection, effort, ...free };
};
const planner = builder("big", "low");
const chosen = builder("quick", "high");
const builders: Builders = {
  planner,
  usual: chosen,
  groups: [{ account: "Work", builders: [planner, chosen] }],
  choose: () => {},
  chooseEffort: () => {},
};

it("offers the effort of the chosen builder, below that builder", () => {
  const [who, ...more] = buildMenu(builders);
  expect(more.map(({ id }) => id)).toEqual(["note"]);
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
  expect(pickedEffort("note")).toBeNull();
});

it("builds after a note only what the button still offers", () => {
  const shown = "Build with Quick 5";
  expect(stillOffered(shown, { label: shown, canBuild: true })).toBe(true);
  // A message began to wait, or the connection was lost, while the note was written.
  expect(stillOffered(shown, { label: shown, canBuild: false })).toBe(false);
  // Another builder was chosen on the Mac.
  expect(stillOffered(shown, { label: "Build", canBuild: true })).toBe(false);
});
