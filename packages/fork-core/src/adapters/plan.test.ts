import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerConfig } from "@t3tools/contracts/server";
import { expect, it } from "vite-plus/test";

import { planBar } from "../plan.ts";
import { buildProgress, planFactsOf, planIn, plannerIn } from "./plan.ts";

const HERE = ThreadId.make("here");
const pick = (account: string, model: string): ModelSelection => ({
  instanceId: ProviderInstanceId.make(account),
  model,
});
const PLANNER = pick("work", "maker-big-5");
const OTHER = pick("home", "maker-quick-5-6");

const written = (id: string, status: string, runId = `r-${id}`) => ({
  id,
  kind: "proposed_plan",
  status,
  markdown: `# ${id}`,
  runId,
});
const item = (planId: string) => ({
  type: "proposed_plan",
  planId,
  markdown: `# ${planId}, whole`,
});
const list = (runId: string, reportedByRunId: string, ...statuses: ReadonlyArray<string>) => ({
  id: runId,
  kind: "todo_list",
  status: "active",
  runId,
  reportedByRunId,
  steps: statuses.map((status) => ({ id: status, text: `Step ${status}`, status })),
});
// Only what these functions read.
const thread = (some: object = {}) =>
  ({
    thread: { id: HERE, modelSelection: PLANNER },
    // Not in the order they were written.
    plans: [written("b", "active"), written("a", "superseded"), list("r-a", "r-a", "pending")],
    turnItems: [item("a"), item("b")],
    messages: [
      { id: "m1", createdBy: "user" },
      { id: "m2", createdBy: "agent" },
    ],
    runs: [{ id: "r-b", status: "completed", userMessageId: "m0" }],
    ...some,
  }) as unknown as ThreadStructure;
const facts = (some: object = {}, showInteractionModeToggle = true) =>
  planFactsOf({
    mode: "plan",
    selection: PLANNER,
    config: {
      providers: [{ instanceId: "work", showInteractionModeToggle }],
    } as unknown as ServerConfig,
    thread: thread(some),
    mayAct: true,
    connected: true,
  });

it("takes the newest plan with its full text, and what the one before said", () => {
  expect(planIn(thread())).toEqual({
    id: "b",
    markdown: "# b, whole",
    turn: "r-b",
    isSent: false,
    before: "# a, whole",
  });
  // A day later only the plan itself is loaded.
  expect(planIn(thread({ plans: [written("b", "active")], turnItems: [] }))).toMatchObject({
    markdown: "# b",
    before: null,
  });
  expect(planIn(thread({ plans: [] }))).toBeNull();
});

it("goes back to the plan before one that was cut off or taken back", () => {
  const plans = [written("a", "active"), written("b", "draft")];
  expect(planIn(thread({ plans }))?.id).toBe("a");
  expect(planIn(thread({ runs: [{ id: "r-b", status: "rolled_back" }] }))?.id).toBe("a");
});

it("offers nothing once Build was tapped, though an older plan is still open", () => {
  const plans = [written("a", "active"), written("b", "completed")];
  expect(planBar(facts({ plans }))).toBeNull();
  // The next plan is ready again.
  const next = { plans: [...plans, written("c", "active")], turnItems: [item("b"), item("c")] };
  expect(planBar(facts(next))).toMatchObject({ kind: "ready", plan: { id: "c" } });
});

it("tells a working thread and a person's waiting message from an agent's report", () => {
  const queued = (userMessageId: string) => ({ status: "queued", userMessageId });
  expect(facts({ runs: [{ status: "running", userMessageId: "m0" }] }).working).toBe(true);
  expect(facts({ runs: [queued("m1"), queued("m2")] })).toMatchObject({
    working: false,
    waiting: 1,
  });
});

it("does not search a conversation that is not planning", () => {
  const long = thread();
  const searched = (): never => {
    throw new Error("searched");
  };
  const untouched = {
    ...long,
    get turnItems() {
      return searched();
    },
    get plans() {
      return searched();
    },
    get messages() {
      return searched();
    },
  };
  const known = { selection: PLANNER, config: null, mayAct: true, connected: true };
  expect(planFactsOf({ ...known, mode: "default", thread: untouched }).plan).toBeNull();
});

it("knows which agent cannot plan", () => {
  expect(facts({}, false).canPlan).toBe(false);
  expect(facts().canPlan).toBe(true);
});

it("follows a build in the agent's own task list, also after a stop", () => {
  const sourcePlanRef = { threadId: HERE, planId: "b" };
  const plans = [
    ...thread().plans,
    // Begun while planning; the build goes on with it.
    list("r-b", "r1", "completed", "running", "pending"),
  ];
  const progress = (...runs: ReadonlyArray<object>) => buildProgress(thread({ plans, runs }));
  const words = "1 of 3 steps done · Now: Step running";
  expect(progress({ id: "r1", status: "running", sourcePlanRef })).toBe(words);
  for (const link of [
    "manualContinuationOfRunId",
    "usageLimitContinuationOfRunId",
    "restartContinuationOfRunId",
  ])
    expect(
      progress(
        { id: "r0", status: "interrupted", sourcePlanRef },
        { id: "r1", status: "running", [link]: "r0" },
      ),
    ).toBe(words);
  expect(progress({ id: "r2", status: "running", sourcePlanRef })).toBe("At work");
  expect(progress({ id: "r1", status: "running" })).toBeNull();
  expect(progress({ id: "r1", status: "completed", sourcePlanRef })).toBeNull();
});

it("takes the model that wrote the plan for the planner", () => {
  const by = (modelSelection: ModelSelection) => ({ runs: [{ id: "r-b", modelSelection }] });
  expect(plannerIn(thread(by(OTHER)))).toBe(OTHER);
  expect(plannerIn(thread())).toBe(PLANNER);
  // The same model on another account: the thread has moved there since.
  expect(plannerIn(thread(by(pick("home", "maker-big-5"))))).toBe(PLANNER);
});
