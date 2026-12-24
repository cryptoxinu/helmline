import { expect, it } from "vite-plus/test";
import { modelName } from "./models.ts";

it.each([
  ["claude-opus-5-6", "Claude Opus 5.6"],
  ["claude-sonnet-6", "Claude Sonnet 6"],
  ["claude-haiku-4-5-20251001", "claude-haiku-4-5-20251001"],
  ["Claude Opus 5.5", "Claude Opus 5.5"],
  ["Default (recommended)", "Default (recommended)"],
])("%s is shown as %s", (name, shown) => {
  expect(modelName(name)).toBe(shown);
});
