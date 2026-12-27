import { expect, it } from "vite-plus/test";

import {
  keepsPlanning,
  type Plan,
  planBar,
  planButton,
  type PlanFacts,
  readyWords,
} from "./plan.ts";

const PLAN: Plan = { id: "b", markdown: "# b", turn: null, isSent: false, before: "# a" };
const facts = (some: Partial<PlanFacts> = {}): PlanFacts => ({
  mode: "plan",
  canPlan: true,
  working: false,
  waiting: 0,
  plan: PLAN,
  mayAct: true,
  connected: true,
  ...some,
});

it("turns on and off between turns", () => {
  expect(planButton(facts({ mode: "default" }))).toEqual({ on: false, enabled: true, why: null });
  expect(planButton(facts())).toEqual({ on: true, enabled: true, why: null });
});

it("says why it cannot change", () => {
  const working = { on: true, enabled: false, why: "working" };
  expect(planButton(facts({ working: true }))).toEqual(working);
  const cannot = { on: false, enabled: false, why: "cannotPlan" };
  expect(planButton(facts({ mode: "default", canPlan: false }))).toEqual(cannot);
  expect(planButton(facts({ connected: false, working: true })).why).toBe("offline");
  expect(planButton(facts({ mayAct: false })).why).toBe("readOnly");
});

it("can always be left with an agent that cannot plan", () => {
  expect(planButton(facts({ canPlan: false }))).toMatchObject({ on: true, enabled: true });
  expect(planBar(facts({ canPlan: false, plan: null }))).toEqual({ kind: "cannotPlan" });
});

it("offers a finished plan once nothing runs, and until it is built", () => {
  expect(planBar(facts())).toEqual({ kind: "ready", plan: PLAN, waiting: 0 });
  // The builder need not be able to plan.
  expect(planBar(facts({ canPlan: false }))?.kind).toBe("ready");
  expect(planBar(facts({ working: true }))).toBeNull();
  expect(planBar(facts({ mode: "default" }))).toBeNull();
  expect(planBar(facts({ plan: null }))).toBeNull();
  expect(planBar(facts({ plan: { ...PLAN, isSent: true } }))).toBeNull();
});

it("lets waiting messages go first", () => {
  const mac = { needsUpdate: false, usual: { ready: true } };
  expect([0, 1, 2].map((waiting) => readyWords(waiting, mac))).toEqual([
    "Reply to change it",
    "Your waiting message goes first",
    "Your 2 waiting messages go first",
  ]);
  expect(readyWords(0, { ...mac, usual: { ready: false } })).toBe("Its model cannot build now");
  expect(readyWords(1, { ...mac, needsUpdate: true })).toBe("Update Helmline on the Mac to build");
});

it("sends Plan along with a message, and never turns it off with one", () => {
  expect(keepsPlanning("plan")).toEqual({ interactionMode: "plan" });
  expect(keepsPlanning("default")).toEqual({});
});
