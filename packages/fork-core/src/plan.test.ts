import { expect, it } from "vite-plus/test";
import {
  type Builder,
  buildLabel,
  buildOrder,
  buildWith,
  currentPlan,
  type Plan,
  planBar,
  planButton,
  type PlanFacts,
  planVersions,
  usualBuilder,
  versionState,
} from "./plan.ts";

const plan = (id: string, status: Plan["status"] = "active"): Plan => ({
  id,
  status,
  markdown: `# ${id}\n\n1. One\n`,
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
  building: null,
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

it("leaves out plans that were rolled back", () => {
  expect(written(plan("a", "superseded"), plan("b"))).toMatchObject([{ id: "b", number: 1 }]);
});

it("takes the newest finished plan", () => {
  expect(currentPlan(written(plan("a"), plan("b")))?.id).toBe("b");
  expect(currentPlan(written(plan("a"), plan("b", "draft")))?.id).toBe("a");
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
});

const version = (status: Plan["status"] = "active") => written(plan("a"), plan("b", status))[1]!;

it("points the planner to its own plan", () => {
  const { text, reference } = buildOrder(version(), { knowsTheTalk: true, note: " ", steps: null });
  expect(text).toMatch(/^Build the plan above \(version 2\)\. It is approved\./);
  expect(text).not.toContain("# b");
  expect(text).toMatch(/when it is done\.$/);
  expect(reference).toBe(true);
});

it("gives another builder the whole plan and the note", () => {
  const { text } = buildOrder(version(), {
    knowsTheTalk: false,
    note: "keep the old address",
    steps: null,
  });
  expect(text).toMatch(/^PLEASE IMPLEMENT THIS PLAN:\n# b\n/);
  expect(text).toContain("From me:\nkeep the old address");
  expect(text).toMatch(/when it is done\.$/);
});

it("builds a plan again without claiming it twice", () => {
  const choice = { knowsTheTalk: true, note: "", steps: null };
  expect(buildOrder(version("completed"), choice).reference).toBe(false);
});

const planner: Builder = { key: "p", label: "Planner", ready: true, fitsThread: true };
const other: Builder = { key: "o", label: "Other 5", ready: true, fitsThread: true };
const here = { planner, newThread: false, canStartClean: true };

it("lets the planner go on where it is", () => {
  const choice = buildWith({ ...here, builder: planner });
  expect(choice).toMatchObject({ isPlanner: true, startClean: false, newThread: false });
  expect(buildLabel(choice)).toBe("Build");
});

it("starts another model clean in the same thread", () => {
  const choice = buildWith({ ...here, builder: other });
  expect(choice).toMatchObject({ isPlanner: false, startClean: true, newThread: false });
  expect(buildLabel(choice)).toBe("Build with Other 5");
});

it("takes a new thread when this one cannot change to the builder", () => {
  const label = "Build with Other 5 in a new thread";
  const builder = { ...other, fitsThread: false };
  expect(buildLabel(buildWith({ ...here, builder }))).toBe(label);
  expect(buildLabel(buildWith({ ...here, builder: other, canStartClean: false }))).toBe(label);
  expect(buildWith({ ...here, builder: planner, newThread: true })).toMatchObject({
    newThread: true,
    startClean: false,
  });
});

it("remembers the builder, and falls back to the planner while that one cannot", () => {
  expect(usualBuilder(other, planner)).toBe(other);
  expect(usualBuilder({ ...other, ready: false }, planner)).toBe(planner);
  expect(usualBuilder(null, planner)).toBe(planner);
});

it("counts the steps while a plan is built, also after the mode went back", () => {
  const building = { number: 2, progress: { done: 3, total: 7 } };
  const build = { mode: "default", building } as const;
  expect(planBar(facts({ ...build, working: true }))).toEqual({ kind: "building", ...building });
  expect(planBar(facts(build))).toBeNull();
});

it("builds a part of a plan and leaves the plan open for the rest", () => {
  const [version] = written(plan("a"));
  const steps = [{ id: "2", title: "Switch reads" }];
  const order = buildOrder(version!, { knowsTheTalk: true, note: "", steps });
  expect(order.reference).toBe(false);
  expect(order.text).toMatch(
    /^Build the plan above.*Build only these steps.*- Step 2: Switch reads/s,
  );
});

it("says which version a plan in the conversation is, and what became of it", () => {
  const versions = written(plan("a"), plan("b"), plan("c", "completed"), plan("d", "draft"));
  const said = (id: string) => {
    const state = versionState(versions, id, null);
    return state && [state.plan.number, state.count, state.state, state.older?.id];
  };
  expect(said("a")).toEqual([1, 3, "Replaced", undefined]);
  expect(said("b")).toEqual([2, 3, "Replaced", "a"]);
  expect(said("c")).toEqual([3, 3, "Built", "b"]);
  expect(said("d")).toBeNull();
  expect(versionState(written(plan("a")), "a", null)?.state).toBe("Ready");
  // The server calls a plan built as soon as its turn is taken.
  expect(versionState(versions, "c", { number: 3, progress: null })?.state).toBe("Building");
});
