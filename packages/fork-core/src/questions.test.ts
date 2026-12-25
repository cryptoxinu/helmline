import { expect, it } from "vite-plus/test";

import { optionLabel } from "./questions.ts";

it.each([
  ["Redis (Recommended)", "Redis", true],
  ["redis (recommended) ", "redis", true],
  ["Recommended settings", "Recommended settings", false],
  ["(Recommended)", "(Recommended)", false],
  ["Postgres", "Postgres", false],
])("shows %j as %j", (label, text, recommended) => {
  expect(optionLabel(label)).toEqual({ text, recommended });
});
