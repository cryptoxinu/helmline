import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";

import type { PlanVersion } from "../plan.ts";
import { buildWith, NO_EXTRAS } from "../planBuild.ts";
import type { ModelBuilder } from "./builders.ts";
import { type Before, type PlanCommands, runBuild, runChange } from "./planCommands.ts";

const HERE = ThreadId.make("here");
const NEW = ThreadId.make("new");
const builder = (account: string, model: string): ModelBuilder => {
  const selection: ModelSelection = { instanceId: ProviderInstanceId.make(account), model };
  const free = { ready: true, fitsThread: true, effort: null, asked: null };
  return { key: model, label: model, account, selection, ...free };
};
const PLANNER = builder("work", "big");
const OTHER = builder("home", "quick");
const PLAN: PlanVersion = {
  id: "a",
  number: 1,
  status: "active",
  turn: null,
  built: [],
  markdown: "# Second",
};
const BEFORE: Before = {
  threadId: HERE,
  mode: "plan",
  access: "full-access",
  pickedAccess: "full-access",
};

const listen = (refuse: keyof PlanCommands | null = null) => {
  const sent: Array<[string, unknown]> = [];
  const note = (name: keyof PlanCommands) => async (input: unknown) => {
    sent.push([name, input]);
    return name !== refuse;
  };
  const commands: PlanCommands = {
    setMode: note("setMode"),
    setAccess: note("setAccess"),
    create: note("create"),
    discard: note("discard"),
    start: note("start"),
  };
  return { sent, commands };
};

const build = async (
  who: ModelBuilder,
  some: {
    newThread?: boolean;
    refuse?: keyof PlanCommands;
    before?: Partial<Before>;
    isRemembered?: boolean;
  } = {},
) => {
  const { sent, commands } = listen(some.refuse);
  const how = { builder: who, planner: PLANNER, canStartClean: true };
  const result = await runBuild({
    before: { ...BEFORE, ...some.before },
    newThreadId: NEW,
    plan: PLAN,
    isRemembered: some.isRemembered ?? true,
    choice: buildWith({ ...how, newThread: some.newThread ?? false }),
    extras: NO_EXTRAS,
    commands,
  });
  return { sent, result, names: sent.map(([name]) => name) };
};
const reference = { threadId: HERE, planId: "a" };
const WHOLE = expect.stringMatching(/^PLEASE IMPLEMENT THIS PLAN:\n# Second/);

it("turns Plan off, then lets the planner build", async () => {
  const { sent, result } = await build(PLANNER);
  expect(result).toBe(HERE);
  expect(sent).toMatchObject([
    ["setMode", "default"],
    [
      "start",
      {
        threadId: HERE,
        text: expect.stringMatching(/^Build the plan above/),
        interactionMode: "default",
        freshContext: false,
        sourceProposedPlan: reference,
      },
    ],
  ]);
});

it("sends the whole plan to a planner that no longer has it", async () => {
  const { sent } = await build(PLANNER, { isRemembered: false });
  expect(sent[1]?.[1]).toMatchObject({ text: WHOLE, freshContext: false });
});

it("gives another model the whole plan and a clean start", async () => {
  const { sent } = await build(OTHER);
  const { selection: modelSelection } = OTHER;
  expect(sent[1]?.[1]).toMatchObject({ modelSelection, freshContext: true, text: WHOLE });
});

it("puts the mode back as it was when the building does not start", async () => {
  const { sent, result } = await build(PLANNER, { refuse: "start" });
  expect(result).toBeNull();
  expect(sent.at(-1)).toEqual(["setMode", "plan"]);
  const off = await build(PLANNER, { refuse: "start", before: { mode: "default" } });
  // Never back to building: Plan may have been turned on somewhere else.
  expect(off.names).toEqual(["setMode", "start"]);
});

it("does not start while Plan is still on", async () => {
  const { names, result } = await build(PLANNER, { refuse: "setMode" });
  expect(result).toBeNull();
  expect(names).toEqual(["setMode"]);
});

it("saves the access that was picked for the next turn first", async () => {
  const before = { pickedAccess: "approval-required" } as const;
  const { sent, names } = await build(PLANNER, { before });
  expect(names).toEqual(["setAccess", "setMode", "start"]);
  expect(sent[0]?.[1]).toBe("approval-required");
  expect((await build(PLANNER, { before, refuse: "setAccess" })).names).toEqual(["setAccess"]);
  const elsewhere = await build(OTHER, { before, newThread: true });
  expect(elsewhere.sent[0]).toMatchObject(["create", { runtimeMode: "approval-required" }]);
});

it("puts the access back as it was when nothing starts", async () => {
  const before = { access: "approval-required", pickedAccess: "full-access" } as const;
  for (const refuse of ["start", "setMode"] as const) {
    const { sent, result } = await build(PLANNER, { before, refuse });
    expect(result).toBeNull();
    expect(sent.at(-1)).toEqual(["setAccess", "approval-required"]);
  }
});

it("builds in a new thread that carries the plan and its name", async () => {
  const { sent, result } = await build(OTHER, { newThread: true });
  expect(result).toBe(NEW);
  expect(sent).toMatchObject([
    ["create", { threadId: NEW, title: "Second", modelSelection: OTHER.selection }],
    ["start", { threadId: NEW, freshContext: false, sourceProposedPlan: reference }],
    ["setMode", "default"],
  ]);
});

it("leaves no empty thread behind", async () => {
  expect((await build(OTHER, { newThread: true, refuse: "create" })).names).toEqual(["create"]);
  const { sent, result } = await build(OTHER, { newThread: true, refuse: "start" });
  expect(result).toBeNull();
  expect(sent.at(-1)).toEqual(["discard", NEW]);
});

it("starts one building for two taps", async () => {
  const [first, second] = await Promise.all([build(PLANNER), build(PLANNER)]);
  expect(first.result).toBe(HERE);
  expect(second.sent).toEqual([]);
  expect((await build(PLANNER)).result).toBe(HERE);
});

it("asks the planner for changes, with Plan on", async () => {
  const change = async (mode: Before["mode"], refuse?: keyof PlanCommands) => {
    const { sent, commands } = listen(refuse);
    const before = { ...BEFORE, mode };
    const isSent = await runChange({ before, text: "Keep the door", planner: PLANNER, commands });
    return { sent, isSent };
  };
  const { sent, isSent } = await change("default");
  expect(isSent).toBe(true);
  expect(sent).toMatchObject([
    ["setMode", "plan"],
    ["start", { text: "Keep the door", interactionMode: "plan", modelSelection: { model: "big" } }],
  ]);
  // The mode it saw last may be old, so it is always said.
  expect((await change("plan")).sent).toMatchObject([
    ["setMode", "plan"],
    ["start", {}],
  ]);
  const refused = await change("default", "start");
  expect(refused.isSent).toBe(false);
  expect(refused.sent.map(([name]) => name)).toEqual(["setMode", "start"]);
});
