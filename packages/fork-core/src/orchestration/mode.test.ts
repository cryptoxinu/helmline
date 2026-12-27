import { expect, it } from "vite-plus/test";
import { autoPlan, autoRequest } from "./mode.ts";
it("recognizes implementation with independent reviews but leaves questions and solo work alone", () => {
  expect(autoRequest("Build the app and audit everything")).toBe(true);
  expect(autoRequest("How would you build and audit this?")).toBe(false);
  expect(autoRequest("Fix it without subagents and audit it")).toBe(false);
  expect(autoRequest("Fix the typo")).toBe(false);
  expect(autoRequest("Review this with parallel agents")).toBe(true);
});
it("routes multi-phase approved plans and respects small selections", () => {
  expect(autoPlan("1. One\n2. Two\n3. Three\n4. Four", "", null)).toBe(true);
  expect(autoPlan("1. One\n2. Two\n3. Three\n4. Four", "", 1)).toBe(false);
  expect(autoPlan("## Phase 1: server\n## Phase 2: client", "", null)).toBe(true);
});
it("respects explicit refusals and multiline requests", () => {
  expect(autoRequest("Build and audit this, do not delegate")).toBe(false);
  expect(autoRequest("Build this without using agents and audit it")).toBe(false);
  expect(autoRequest("Build this\nand do deep audits")).toBe(true);
});
