import { expect, it } from "vite-plus/test";

import { type Builder, buildLabel, buildOrder, usualBuilder } from "./planBuild.ts";

const planner: Builder = { key: "work big", label: "Big 5", ready: true, asked: null };
const other: Builder = { key: "home other", label: "Other 5", ready: true, asked: null };

it("sends the whole plan, and the note last", () => {
  const text = buildOrder("# Door\n\n1. Frame\n", " only the frame ");
  // The Mac leaves messages that begin like this out of the list of earlier prompts.
  expect(text).toMatch(/^PLEASE IMPLEMENT THIS PLAN:\n# Door\n\n1\. Frame\n\n/);
  expect(text).toContain("Keep your task list to the plan's steps");
  expect(text).toMatch(/\n\nFrom me:\nonly the frame$/);
  expect(buildOrder("# Door", " ")).not.toContain("From me:");
});

it("says who builds on the button", () => {
  expect(buildLabel(planner, planner)).toBe("Build");
  expect(buildLabel(other, planner)).toBe("Build with Other 5");
  expect(buildLabel({ ...other, asked: "High" }, planner)).toBe("Build with Other 5 (High)");
});

it("remembers the builder, and falls back to the planner while that one cannot", () => {
  expect(usualBuilder(other, planner)).toBe(other);
  expect(usualBuilder({ ...other, ready: false }, planner)).toBe(planner);
  expect(usualBuilder(null, planner)).toBe(planner);
  // The planner keeps the effort it planned with, unless another one was chosen for building.
  expect(usualBuilder({ ...planner }, planner)).toBe(planner);
  const harder = { ...planner, asked: "High" };
  expect(usualBuilder(harder, planner)).toBe(harder);
});
