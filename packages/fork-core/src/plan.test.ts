import { expect, it } from "vite-plus/test";
import {
  currentPlan,
  keepsPlanning,
  NO_WORK,
  type Plan,
  planBar,
  planButton,
  type PlanFacts,
  planHint,
  planVersions,
  progressWords,
  type PlanWork,
  versionState,
} from "./plan.ts";

const plan = (id: string, status: Plan["status"] = "active"): Plan => ({
  id,
  status,
  markdown: `# ${id}\n\n1. One\n2. Two\n3. Three\n`,
  turn: null,
  built: [],
});
const written = (...plans: ReadonlyArray<Plan>) =>
  planVersions(
    plans,
    plans.map(({ id }) => id),
  );
const facts = (some: Partial<PlanFacts> = {}): PlanFacts => ({
  mode: "plan",
  canPlan: true,
  working: false,
  waiting: 0,
  versions: written(plan("a"), plan("b")),
  work: NO_WORK,
  mayAct: true,
  connected: true,
  ...some,
});

it("turns on and off between turns", () => {
  expect(planButton(facts({ mode: "default" }))).toEqual({ on: false, enabled: true, why: null });
  expect(planButton(facts())).toEqual({ on: true, enabled: true, why: null });
});

it("says why it cannot change", () => {
  expect(planButton(facts({ working: true }))).toEqual({
    on: true,
    enabled: false,
    why: "working",
  });
  expect(planButton(facts({ mode: "default", canPlan: false })).why).toBe("cannotPlan");
  expect(planButton(facts({ mode: "default", canPlan: false })).enabled).toBe(false);
  expect(planButton(facts({ connected: false, working: true })).why).toBe("offline");
  expect(planButton(facts({ mayAct: false })).why).toBe("readOnly");
});

it("can always be left with an agent that cannot plan", () => {
  expect(planButton(facts({ canPlan: false }))).toMatchObject({ on: true, enabled: true });
});

it("numbers plans as they were written, however the server lists them", () => {
  const versions = planVersions([plan("z"), plan("old"), plan("a")], ["z", "a"]);
  expect(versions.map(({ id, number }) => [id, number])).toEqual([
    ["old", 1],
    ["z", 2],
    ["a", 3],
  ]);
});

it("does not count a plan that was cut off", () => {
  const versions = written(plan("a"), plan("half", "draft"), plan("b"));
  expect(currentPlan(versions)).toMatchObject({ id: "b", number: 2 });
  expect(versionState(versions, "b", NO_WORK)).toMatchObject({ count: 2, older: { id: "a" } });
  // The bar finds its plan by the number.
  expect(versions.filter(({ number }) => number === 2)).toHaveLength(1);
});

it("keeps the plans that a newer one replaced", () => {
  const versions = written(plan("a", "superseded"), plan("b"));
  expect(versions.map(({ id, number }) => [id, number])).toEqual([
    ["a", 1],
    ["b", 2],
  ]);
  expect(currentPlan(versions)?.id).toBe("b");
});

it("takes the newest finished plan", () => {
  expect(currentPlan(written(plan("a"), plan("b")))?.id).toBe("b");
  expect(currentPlan(written(plan("a"), plan("b", "draft")))?.id).toBe("a");
  // The one that replaced it was taken back.
  expect(currentPlan(written(plan("a", "superseded"), plan("b", "superseded")))?.id).toBe("b");
  expect(currentPlan([])).toBeNull();
});

it("offers a finished plan once nothing runs", () => {
  expect(planBar(facts())).toMatchObject({ kind: "ready", plan: { number: 2 } });
  expect(planBar(facts({ working: true }))).toBeNull();
  expect(planBar(facts({ mode: "default" }))).toBeNull();
  expect(planBar(facts({ versions: [] }))).toBeNull();
});

it("lets waiting messages go first", () => {
  expect(planBar(facts({ waiting: 2 }))).toMatchObject({ kind: "waiting", count: 2 });
});

it("offers nothing when the newest plan was built, though an older one is still open", () => {
  expect(planBar(facts({ versions: written(plan("a"), plan("b", "completed")) }))).toBeNull();
  // The server cannot call a plan built that it had called replaced.
  const again = { versions: written(plan("a", "superseded")) };
  expect(planBar(facts(again))?.kind).toBe("ready");
  expect(planBar(facts({ ...again, work: { ...NO_WORK, isBuilt: true } }))).toBeNull();
});

const work = (some: Partial<PlanWork>): PlanWork => ({ ...NO_WORK, ...some });

it("counts the steps while a plan is built, also after the mode went back", () => {
  const building = { number: 2, progress: { done: 3, total: 7, step: "Switch reads" } };
  const build = { mode: "default", work: work({ building }) } as const;
  expect(planBar(facts({ ...build, working: true }))).toEqual({ kind: "building", ...building });
  expect(planBar(facts(build))).toBeNull();
});

it("offers the rest of a plan after a part of it, though Plan is off", () => {
  const partly = facts({ mode: "default", work: work({ built: ["2"], inParts: true }) });
  expect(planBar(partly)).toMatchObject({
    kind: "ready",
    parts: { total: 3, done: ["2"], rest: [{ id: "1" }, { id: "3" }] },
  });
  // After another message the bar is gone, and comes back with Plan.
  const later = work({ built: ["2"] });
  expect(planBar(facts({ mode: "default", work: later }))).toBeNull();
  expect(planBar(facts({ work: later }))).toMatchObject({ parts: { done: ["2"] } });
  expect(planBar(facts())).toMatchObject({ kind: "ready", parts: null });
});

it("warns when Plan is on for an agent that would build at once", () => {
  expect(planBar(facts({ versions: [], canPlan: false }))).toEqual({ kind: "cannotPlan" });
  expect(planBar(facts({ versions: [], canPlan: false, mode: "default" }))).toBeNull();
  // Such an agent can still build a plan that another one made.
  expect(planBar(facts({ canPlan: false }))?.kind).toBe("ready");
});

it("says in the empty message box what comes next", () => {
  expect(planHint(facts({ versions: [] }), "wide")).toBe(
    "Describe what you want, and get a plan first",
  );
  expect(planHint(facts(), "wide")).toBe("Say what to change in the plan");
  expect(planHint(facts({ mode: "default" }), "wide")).toBeNull();
  expect(planHint(facts({ working: true }), "wide")).toBeNull();
  expect(planHint(facts({ canPlan: false }), "wide")).toBeNull();
});

it("says which version a plan in the conversation is, and what became of it", () => {
  const versions = written(plan("a"), plan("b"), plan("c", "completed"), plan("d", "draft"));
  const said = (id: string, some: Partial<PlanWork> = {}) => {
    const state = versionState(versions, id, work(some));
    return state && [state.plan.number, state.count, state.state, state.older?.id];
  };
  expect(said("a")).toEqual([1, 3, "Replaced", undefined]);
  expect(said("b")).toEqual([2, 3, "Replaced", "a"]);
  expect(said("c")).toEqual([3, 3, "Built", "b"]);
  expect(said("d")).toBeNull();
  // The server calls a plan built as soon as its turn is taken.
  expect(said("c", { building: { number: 3, progress: null } })?.[2]).toBe("Building");
  expect(said("c", { stopped: true })?.[2]).toBe("Building stopped");
  const alone = (some: Partial<PlanWork>) => versionState(written(plan("a")), "a", work(some));
  expect(alone({})?.state).toBe("Ready");
  expect(alone({ isBuilt: true })?.state).toBe("Built");
  expect(alone({ built: ["1", "2"] })?.state).toBe("2 of 3 steps built");
});

it("says what is done now, and keeps it short on a phone", () => {
  expect(progressWords({ done: 1, total: 3, step: "Send them later" })).toBe(
    "1 of 3 steps done · Now: Send them later",
  );
  expect(progressWords({ done: 3, total: 3, step: null })).toBe("3 of 3 steps done");
  expect(planHint(facts(), "narrow")).toBe("Ask for changes");
  expect(planHint(facts({ versions: [] }), "narrow")).toBe("What to plan?");
});

it("invites no reply while a reply would build", () => {
  const stopped = { work: work({ inParts: true, stopped: true }) };
  expect(planBar(facts({ ...stopped, mode: "default" }))).toMatchObject({
    parts: null,
    canReply: false,
  });
  expect(planBar(facts(stopped))).toMatchObject({ parts: null, canReply: true });
});

it("keeps Plan on for a message that was written with it, and never turns it off", () => {
  expect(keepsPlanning("plan")).toEqual({ interactionMode: "plan" });
  expect(keepsPlanning("default")).toEqual({});
});
