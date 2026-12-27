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
it("declines parallel agents even on an otherwise large plan", () => {
  expect(autoPlan("", "don't use parallel agents", 8)).toBe(false);
  expect(autoRequest("Build this, don't use parallel agents")).toBe(false);
});
it("understands conversational implementation requests and avoids passing questions to agents", () => {
  expect(autoRequest("Yeah, let's go ahead and build the export and do deep audits.")).toBe(true);
  expect(autoRequest("Can you explain how to build a team of agents?")).toBe(false);
  expect(autoRequest("Build this without a crew and audit it")).toBe(false);
  expect(autoRequest("Build this without parallel agents")).toBe(false);
  expect(autoRequest("Build this and do not\ndelegate, then audit it")).toBe(false);
});
it("recognizes explicit delegation in dictated requests and respects negative instructions", () => {
  expect(autoRequest("Please spawn a bunch of subagents and get it done")).toBe(true);
  expect(autoRequest("Okay, go ahead and use orchestration agents for this")).toBe(true);
  expect(autoRequest("Run this with a team of agents")).toBe(true);
  expect(autoRequest("Build it with agents, but don't spin up any subagents")).toBe(false);
  expect(autoRequest("Review the subagent status display")).toBe(false);
  expect(autoRequest("Fix the subagent icon")).toBe(false);
  expect(autoRequest("Build this and skip the independent audit")).toBe(false);
});

it("keeps small bounded delegation native while routing larger or coordinated requests", () => {
  expect(autoRequest("Spawn 2 subagents, one to read a manifest and one to read the config")).toBe(
    false,
  );
  expect(autoRequest("Please launch 1 agent to inspect the release notes")).toBe(false);
  expect(autoRequest("Spawn two subagents to read the manifests")).toBe(false);
  expect(autoRequest("Spawn 3 subagents for the migration")).toBe(true);
  expect(autoRequest("Spawn 2 subagents and orchestrate their follow-up")).toBe(true);
  expect(autoRequest("Spawn 2 subagents for independent audits")).toBe(true);
});
