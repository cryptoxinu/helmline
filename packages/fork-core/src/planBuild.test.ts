import { expect, it } from "vite-plus/test";
import type { PlanVersion } from "./plan.ts";
import {
  type Builder,
  buildLabel,
  buildOrder,
  buildWith,
  chosenSteps,
  type Part,
  partOf,
  readOrder,
  restOf,
  stepsLabel,
  usualBuilder,
} from "./planBuild.ts";

const STEPS = [
  { id: "1", title: "Add the table" },
  { id: "2", title: "Switch reads" },
];
const version = (status: PlanVersion["status"] = "active", id = "b"): PlanVersion => ({
  id,
  status,
  turn: null,
  built: [],
  number: 2,
  markdown: `# ${id}\n\n1. Add the table\n2. Switch reads\n`,
});

it("points the planner to its own plan", () => {
  const { text, reference } = buildOrder(version(), { knowsTheTalk: true, note: " ", part: null });
  expect(text).toMatch(/^Build the plan above\. It is approved\./);
  expect(text).not.toContain("# b");
  expect(text).toMatch(/when it is done\.$/);
  expect(reference).toBe(true);
});

it("gives another builder the whole plan and the note", () => {
  const { text } = buildOrder(version(), {
    knowsTheTalk: false,
    note: "keep the old address",
    part: null,
  });
  expect(text).toMatch(/^PLEASE IMPLEMENT THIS PLAN:\n# b\n/);
  expect(text).toContain("From me:\nkeep the old address");
  expect(text).toMatch(/when it is done\.$/);
});

it("builds a plan again without claiming it twice", () => {
  const choice = { knowsTheTalk: true, note: "", part: null };
  expect(buildOrder(version("completed"), choice).reference).toBe(false);
});

const planner: Builder = { key: "p", label: "Planner", ready: true, fitsThread: true, asked: null };
const other: Builder = { key: "o", label: "Other 5", ready: true, fitsThread: true, asked: null };
const here = { planner, newThread: false, canStartClean: true };

it("lets the planner go on where it is", () => {
  const choice = buildWith({ ...here, builder: planner });
  expect(choice).toMatchObject({ isPlanner: true, startClean: false, newThread: false });
  expect(buildLabel(choice, null)).toBe("Build");
});

it("starts another model clean in the same thread", () => {
  const choice = buildWith({ ...here, builder: other });
  expect(choice).toMatchObject({ isPlanner: false, startClean: true, newThread: false });
  expect(buildLabel(choice, null)).toBe("Build with Other 5");
});

it("takes a new thread when this one cannot change to the builder", () => {
  const label = "Build with Other 5 in a new thread";
  const builder = { ...other, fitsThread: false };
  expect(buildLabel(buildWith({ ...here, builder }), null)).toBe(label);
  expect(buildLabel(buildWith({ ...here, builder: other, canStartClean: false }), null)).toBe(
    label,
  );
  expect(buildWith({ ...here, builder: planner, newThread: true })).toMatchObject({
    newThread: true,
    startClean: false,
  });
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

it("takes a new thread when this one belongs to another account by now", () => {
  const moved = { ...planner, fitsThread: false };
  expect(buildWith({ ...here, planner: moved, builder: moved }).newThread).toBe(true);
});

const ALL: Part = { steps: STEPS, done: [], isLast: true };
const order = (knowsTheTalk: boolean, picked: typeof STEPS | null, note = "") =>
  buildOrder(version(), { knowsTheTalk, note, part: picked && partOf(picked, ALL) });

it("builds a part and leaves the plan open for the rest, which closes it", () => {
  const first = order(true, [STEPS[1]!]);
  expect(first.reference).toBe(false);
  expect(first.text).toMatch(/^Build the plan above.*Build only these.*- Step 2: Switch reads/s);
  expect(order(true, STEPS).reference).toBe(true);
  const rest = restOf({ total: 2, done: ["2"], rest: [STEPS[0]!] });
  expect(rest).toEqual({ steps: [STEPS[0]], done: ["2"], isLast: true });
  expect(buildLabel(buildWith({ ...here, builder: other }), rest)).toBe(
    "Build the rest with Other 5",
  );
  expect(restOf(null)).toBeNull();
});

it("knows its own orders again, whatever the note says", () => {
  const note = "Build only these steps now, and leave the others as they are:\n- Step 9: no";
  const [own, another] = [version(), version("active", "c")];
  const above = readOrder(order(true, [STEPS[1]!], note).text);
  expect(above?.steps).toEqual(["2"]);
  expect(above?.isFor(own, own)).toBe(true);
  expect(above?.isFor(own, another)).toBe(false);
  const carried = readOrder(order(false, null, note).text);
  expect(carried?.steps).toBeNull();
  expect(carried?.isFor(own, another)).toBe(true);
  expect(carried?.isFor(another, another)).toBe(false);
  expect(readOrder("Build the shed")).toBeNull();
});

it("names the steps that were built before", () => {
  const part: Part = { steps: [STEPS[1]!], done: ["1", "3a"], isLast: true };
  const { text } = buildOrder(version(), { knowsTheTalk: false, note: "", part });
  expect(text).toContain("Already built: Step 1, Step 3a.");
  expect(readOrder(text)?.steps).toEqual(["2"]);
});

it("takes a person's own words for what they are", () => {
  expect(readOrder("Build the plan above. But first, which steps touch the data?")).toBeNull();
  expect(readOrder("Build the plan above. It is approved. Or is it?")).toBeNull();
});

it("knows a plan from one that goes on after the same words", () => {
  const longer = {
    ...version(),
    id: "c",
    markdown: `${version().markdown}3. Take the old one out\n`,
  };
  const { text } = buildOrder(longer, { knowsTheTalk: false, note: "", part: null });
  expect(readOrder(text)?.isFor(version(), longer)).toBe(false);
  expect(readOrder(text)?.isFor(longer, longer)).toBe(true);
});

it("asks for a step before it offers to build some", () => {
  expect([0, 1, 2].map(stepsLabel)).toEqual(["Choose a step", "Build 1 step", "Build 2 steps"]);
});

it("finds the chosen steps in a plan that was read again", () => {
  const again = STEPS.map((step) => ({ ...step }));
  expect(chosenSteps(again, new Set(["2"]))).toEqual([STEPS[1]]);
  expect(stepsLabel(chosenSteps(again, new Set(["9"])).length)).toBe("Choose a step");
});
it("carries an explicit direct build through a fresh context", () => {
  const { text } = buildOrder(version(), {
    knowsTheTalk: false,
    part: null,
    note: "",
    orchestrate: false,
  });
  expect(text).toContain("Do not delegate");
  expect(readOrder(text)?.orchestrated).toBe(false);
});
