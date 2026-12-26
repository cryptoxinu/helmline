import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerConfig } from "@t3tools/contracts/server";
import { expect, it } from "vite-plus/test";

import { currentPlan, planBar } from "../plan.ts";
import { buildOrder, partOf } from "../planBuild.ts";
import { planSteps } from "../planSteps.ts";
import {
  builderGroups,
  builderOf,
  planFactsOf,
  plannerIn,
  planPlaceOf,
  remembersPlan,
  versionsIn,
} from "./plan.ts";

const HERE = ThreadId.make("here");
const pick = (account: string, model: string): ModelSelection => ({
  instanceId: ProviderInstanceId.make(account),
  model,
});
const PLANNER = pick("work", "maker-big-5");
const OTHER = pick("home", "maker-quick-5-6");

const provider = (instanceId: string, some: object = {}) => ({
  instanceId,
  driver: "claudeAgent",
  displayName: instanceId,
  enabled: true,
  installed: true,
  auth: { status: "authenticated" },
  models: [
    { slug: "maker-big-5", name: "maker-big-5" },
    { slug: "maker-quick-5-6", name: "maker-quick-5-6" },
    { slug: "maker-old-3", name: "maker-old-3", isLegacy: true },
  ],
  ...some,
});
// Only what these functions read; the rest of the server's answer is long.
const config = (...providers: ReadonlyArray<object>) =>
  ({
    providers,
    settings: { providerModelPreferences: { home: { hiddenModels: ["maker-big-5"] } } },
  }) as unknown as ServerConfig;
const CONFIG = config(
  provider("work"),
  provider("home"),
  provider("out", { auth: { status: "unauthenticated" } }),
);

const SECOND = "# Second\n\n1. Add the table\n2. Switch reads\n3. Drop the old one";
const thread = (some: object = {}) =>
  ({
    thread: { id: HERE, modelSelection: PLANNER },
    plans: [
      { id: "z", kind: "proposed_plan", status: "superseded", markdown: "", runId: "r-z" },
      { id: "a", kind: "proposed_plan", status: "active", markdown: SECOND, runId: "r-a" },
      { id: "list", kind: "todo_list", status: "active", steps: [] },
    ],
    turnItems: [
      { type: "proposed_plan", planId: "z", markdown: "# First", status: "completed" },
      { type: "proposed_plan", planId: "a", markdown: SECOND, status: "completed" },
    ],
    messages: [
      { id: "m1", createdBy: "user" },
      { id: "m2", createdBy: "agent" },
    ],
    runs: [{ status: "completed", userMessageId: "m0" }],
    providerSessions: [],
    providerThreads: [],
    ...some,
  }) as unknown as ThreadStructure;

const facts = (some: object = {}, selection = PLANNER, of = CONFIG) =>
  planFactsOf({
    mode: "plan",
    selection,
    config: of,
    thread: thread(some),
    mayAct: true,
    connected: true,
  });

it("reads the plans in the order of the conversation, with their full text", () => {
  expect(facts().versions).toMatchObject([
    { id: "z", number: 1, markdown: "# First" },
    { id: "a", number: 2, markdown: SECOND },
  ]);
});

it("leaves out a plan that was taken back, and one that is not in the conversation", () => {
  const ids = (some: object) => facts(some).versions.map(({ id }) => id);
  expect(ids({ runs: [{ id: "r-z", status: "rolled_back" }] })).toEqual(["a"]);
  expect(ids({ turnItems: thread().turnItems.slice(1) })).toEqual(["a"]);
});

it("tells a working thread and a person's waiting message from an agent's report", () => {
  const queued = (userMessageId: string) => ({ status: "queued", userMessageId });
  expect(facts({ runs: [{ status: "running", userMessageId: "m0" }] }).working).toBe(true);
  const waiting = facts({ runs: [queued("m1"), queued("m2")] });
  expect(waiting).toMatchObject({ working: false, waiting: 1 });
  expect(planBar(waiting)).toMatchObject({ kind: "waiting", count: 1 });
});

it("knows which agent cannot plan", () => {
  const cannot = config(provider("work", { showInteractionModeToggle: false }));
  expect(facts({}, PLANNER, cannot).canPlan).toBe(false);
  expect(facts().canPlan).toBe(true);
});

it("offers the models that can build now, by account", () => {
  const groups = builderGroups({ config: CONFIG, thread: thread(), now: 0 });
  expect(
    groups.map(({ account, builders }) => [account, builders.map(({ label }) => label)]),
  ).toEqual([
    ["work", ["Maker Big 5", "Maker Quick 5.6"]],
    ["home", ["Maker Quick 5.6"]],
  ]);
});

it("keeps a remembered model that is gone, but not as ready", () => {
  const gone = builderOf({
    selection: pick("work", "maker-gone-4"),
    config: CONFIG,
    thread: thread(),
    now: 0,
  });
  expect(gone).toMatchObject({ label: "Maker Gone 4", ready: false });
});

it("offers the version before one that was stopped halfway", () => {
  const [first, second] = thread().turnItems;
  const { versions } = facts({ turnItems: [first, { ...second, status: "interrupted" }] });
  expect(currentPlan(versions)?.id).toBe("z");
  // The agent put this one away after it was built.
  const plans = [{ ...thread().plans[1]!, status: "completed" }];
  const built = facts({ plans, turnItems: [{ ...second, status: "cancelled" }] });
  expect(currentPlan(built.versions)).toMatchObject({ id: "a", status: "completed" });
});

/** Both plans, and then a turn for each of these messages. */
const after = (
  ...turns: ReadonlyArray<{ readonly text?: string; readonly [key: string]: unknown }>
) =>
  thread({
    messages: turns.map(({ text = "" }, index) => ({ id: `m${index}`, text, createdBy: "user" })),
    runs: [
      { id: "r-z", status: "completed", userMessageId: "", providerInstanceId: "work" },
      { id: "r-a", status: "completed", userMessageId: "", providerInstanceId: "work" },
      ...turns.map((turn, index) => ({
        id: `r${index}`,
        status: "completed",
        userMessageId: `m${index}`,
        providerInstanceId: "work",
        ...turn,
      })),
    ],
  });
const PLAN = currentPlan(versionsIn(thread()))!;
const STEPS = planSteps(SECOND);
const orderFor = (knowsTheTalk: boolean, ...ids: ReadonlyArray<string>) => {
  const picked = STEPS.filter(({ id }) => ids.includes(id));
  const part = ids.length === 0 ? null : partOf(picked, { steps: STEPS, done: [], isLast: true });
  return buildOrder(PLAN, { knowsTheTalk, note: "", part }).text;
};
const workOf = (of: ThreadStructure) => facts(of).work;

it("follows the build in the agent's task list", () => {
  const step = (status: string) => ({ id: status, text: status, status });
  const sourcePlanRef = { threadId: HERE, planId: "a" };
  const building = after({ status: "running", sourcePlanRef });
  const list = (runId: string, reportedByRunId: string, ...steps: ReadonlyArray<object>) => ({
    id: runId,
    kind: "todo_list",
    status: "active",
    runId,
    reportedByRunId,
    steps,
  });
  // The second list was begun while planning, and the build goes on with it.
  const plans = [
    ...thread().plans,
    list("r-z", "r-z", step("pending")),
    list("r-a", "r0", step("completed"), step("running")),
  ];
  expect(facts({ ...building, plans }).work.building).toEqual({
    number: 2,
    progress: { done: 1, total: 2, step: "running" },
  });
  expect(workOf(building).building).toEqual({ number: 2, progress: null });
  expect(workOf(after({ sourcePlanRef })).building).toBeNull();
});

it("knows a part and a second building by what they ask for", () => {
  const status = "running";
  const number = (text: string) => workOf(after({ status, text })).building?.number;
  expect(number(orderFor(true, "2"))).toBe(2);
  expect(number(orderFor(false))).toBe(2);
  expect(number("Fix the door")).toBeUndefined();
});

it("adds up the steps that were built, not those that were stopped", () => {
  const done = after({ text: orderFor(true, "2") }, { text: orderFor(false, "1") });
  expect(workOf(done)).toMatchObject({ built: ["2", "1"], inParts: true, stopped: false });
  const stopped = after({ text: orderFor(true, "2"), status: "interrupted" });
  expect(workOf(stopped)).toMatchObject({ built: [], inParts: true, stopped: true });
  const later = after({ text: orderFor(true, "2") }, { text: "And the door?" });
  expect(workOf(later)).toMatchObject({ built: ["2"], inParts: false });
});

it("goes on counting when a stopped building was resumed", () => {
  const first = { text: orderFor(true, "2"), status: "interrupted" };
  for (const link of [
    "manualContinuationOfRunId",
    "usageLimitContinuationOfRunId",
    "restartContinuationOfRunId",
  ]) {
    expect(workOf(after(first, { [link]: "r0", status: "running" })).building?.number).toBe(2);
    const done = workOf(after(first, { [link]: "r0" }));
    expect(done).toMatchObject({ built: ["2"], inParts: true, stopped: false });
  }
});

it("remembers parts whose turns are no longer loaded, and knows when all is built", () => {
  const kept = (...builtParts: ReadonlyArray<{ runId: string; steps: ReadonlyArray<string> }>) => {
    const talk = after({ text: "And the door?" }, { status: "rolled_back" });
    const plans = talk.plans.map((plan) => (plan.id === "a" ? { ...plan, builtParts } : plan));
    return workOf({ ...talk, plans } as unknown as ThreadStructure);
  };
  const first = { runId: "old", steps: ["2"] };
  expect(kept(first)).toMatchObject({ built: ["2"], inParts: false, isBuilt: false });
  // The second turn was taken back, and what it built with it.
  expect(kept(first, { runId: "r1", steps: ["1", "3"] }).built).toEqual(["2"]);
  expect(kept(first, { runId: "other", steps: ["1", "3"] }).isBuilt).toBe(true);
  expect(workOf(after({ text: orderFor(true) })).isBuilt).toBe(true);
  expect(workOf(after({ text: orderFor(true), status: "failed" })).isBuilt).toBe(false);
});

it("sends the plan again once the agent may have lost it", () => {
  const remembers = (of: ThreadStructure, id = "a") => {
    const versions = versionsIn(of);
    return remembersPlan(
      of,
      versions,
      versions.find((version) => version.id === id)!,
    );
  };
  expect(remembers(after({ text: "And the door?" }))).toBe(true);
  expect(remembers(after({ freshContext: true }))).toBe(false);
  expect(remembers(after({ providerInstanceId: "home" }))).toBe(false);
  expect(remembers(after(), "z")).toBe(false);
  // A summary of the conversation is not the plan that was approved.
  const compacted = (runId: string | null) => ({
    ...after({ text: "And the door?" }),
    turnItems: [...thread().turnItems, { type: "compaction", runId }],
  });
  expect(remembers(compacted("r0") as ThreadStructure)).toBe(false);
  expect(remembers(compacted("r-z") as ThreadStructure)).toBe(true);
  // The turn is loaded for its task list alone, and a summary after it may be missing.
  const partly = { ...after({ text: "And the door?" }), turnItems: [] };
  expect(remembers(partly as unknown as ThreadStructure)).toBe(false);
  // Its turn is older than what is loaded.
  expect(remembers(thread())).toBe(false);
});

it("takes the model that wrote the plan for the planner", () => {
  const run = (modelSelection: ModelSelection) => [{ id: "r-a", modelSelection }];
  expect(plannerIn(thread({ runs: run(OTHER) }))).toBe(OTHER);
  expect(plannerIn(thread())).toBe(PLANNER);
  // The same model on another account: the thread has moved there since.
  expect(plannerIn(thread({ runs: run(pick("home", "maker-big-5")) }))).toBe(PLANNER);
});

it("lets a plan be built only in the thread that wrote it", () => {
  const row = (visibility: string, type = "proposed_plan") =>
    ({ visibility, item: { type, threadId: HERE, planId: "a" } }) as never;
  expect(planPlaceOf(row("local"))).toEqual({ threadId: HERE, planId: "a" });
  expect(planPlaceOf(row("inherited"))).toBeNull();
  expect(planPlaceOf(row("local", "reasoning"))).toBeNull();
  expect(planPlaceOf(undefined)).toBeNull();
});
