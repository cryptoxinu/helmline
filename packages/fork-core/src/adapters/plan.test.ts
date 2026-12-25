import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import {
  type ModelSelection,
  ProviderInstanceId,
  type ServerConfig,
  ThreadId,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { buildWith, planBar, planVersions } from "../plan.ts";
import { type BuildCommands, builderGroups, builderOf, planFactsOf, runBuild } from "./plan.ts";

const HERE = ThreadId.make("here");
const NEW = ThreadId.make("new");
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

const thread = (some: object = {}) =>
  ({
    thread: { id: HERE, modelSelection: PLANNER },
    plans: [
      { id: "z", kind: "proposed_plan", status: "active", markdown: "" },
      { id: "a", kind: "proposed_plan", status: "active", markdown: "# Second" },
      { id: "list", kind: "todo_list", status: "active", steps: [] },
    ],
    turnItems: [
      { type: "proposed_plan", planId: "z", markdown: "# First" },
      { type: "proposed_plan", planId: "a", markdown: "# Second" },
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
    { id: "a", number: 2, markdown: "# Second" },
  ]);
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

const PLAN = planVersions([{ id: "a", status: "active", markdown: "# Second" }], ["a"])[0]!;
const builder = (selection: ModelSelection) => ({
  ...builderOf({ selection, config: CONFIG, thread: thread(), now: 0 }),
  fitsThread: true,
});
const build = async (
  selection: ModelSelection,
  newThread = false,
  refuse: keyof BuildCommands | null = null,
) => {
  const sent: Array<unknown> = [];
  const note = (name: keyof BuildCommands) => async (input: unknown) => {
    sent.push([name, input]);
    return name !== refuse;
  };
  const result = await runBuild({
    threadId: HERE,
    newThreadId: NEW,
    plan: PLAN,
    choice: buildWith({
      builder: builder(selection),
      planner: builder(PLANNER),
      newThread,
      canStartClean: true,
    }),
    extras: { note: "", steps: null },
    commands: { setMode: note("setMode"), create: note("create"), start: note("start") },
  });
  return { sent, result };
};
const reference = { threadId: HERE, planId: "a" };

it("turns Plan off, then lets the planner build", async () => {
  const { sent, result } = await build(PLANNER);
  expect(result).toBe(HERE);
  expect(sent).toMatchObject([
    ["setMode", "default"],
    ["start", { threadId: HERE, freshContext: false, sourceProposedPlan: reference }],
  ]);
});

it("gives another model the whole plan and a clean start", async () => {
  const { sent } = await build(OTHER);
  expect(sent[1]).toMatchObject([
    "start",
    {
      modelSelection: OTHER,
      freshContext: true,
      text: expect.stringMatching(/^PLEASE IMPLEMENT THIS PLAN:\n# Second/),
    },
  ]);
});

it("puts Plan back on when the building does not start", async () => {
  const { sent, result } = await build(PLANNER, false, "start");
  expect(result).toBeNull();
  expect(sent.at(-1)).toEqual(["setMode", "plan"]);
});

it("does not start while Plan is still on", async () => {
  const { sent, result } = await build(PLANNER, false, "setMode");
  expect(result).toBeNull();
  expect(sent).toHaveLength(1);
});

it("builds in a new thread that carries the plan and its name", async () => {
  const { sent, result } = await build(OTHER, true);
  expect(result).toBe(NEW);
  expect(sent).toMatchObject([
    ["create", { threadId: NEW, title: "Second", modelSelection: OTHER }],
    ["start", { threadId: NEW, freshContext: false, sourceProposedPlan: reference }],
    ["setMode", "default"],
  ]);
  expect((await build(OTHER, true, "create")).sent).toHaveLength(1);
});

it("follows the build in the agent's task list", () => {
  const step = (status: string) => ({ id: status, text: status, status });
  const run = { id: "r1", status: "running", sourcePlanRef: { threadId: HERE, planId: "a" } };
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
    list("r-old", "r-old", step("pending")),
    list("r0", "r1", step("completed"), step("running")),
  ];
  expect(facts({ runs: [run], plans }).building).toEqual({
    number: 2,
    progress: { done: 1, total: 2 },
  });
  expect(facts({ runs: [run] }).building).toEqual({ number: 2, progress: null });
  expect(facts({ runs: [{ ...run, status: "completed" }], plans }).building).toBeNull();
});
