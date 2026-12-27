import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerConfig } from "@t3tools/contracts/server";
import { expect, it } from "vite-plus/test";

import { type PlanCommands, runBuild } from "./planCommands.ts";

const HERE = ThreadId.make("here");
const selection = { instanceId: ProviderInstanceId.make("work"), model: "big" };
const plan = { id: "a", markdown: "# Door", turn: null, isSent: false, before: null };

const mac = (capabilities: object) =>
  ({ environment: { capabilities } }) as unknown as ServerConfig;

const build = async (
  some: Partial<Parameters<typeof runBuild>[0]> = {},
  refuse: keyof PlanCommands | null = null,
) => {
  const sent: Array<[string, unknown]> = [];
  const note = (name: keyof PlanCommands) => async (input: unknown) => {
    sent.push([name, input]);
    return name !== refuse;
  };
  const result = await runBuild({
    threadId: HERE,
    config: mac({}),
    plan,
    selection,
    startClean: false,
    note: "",
    access: "full-access",
    pickedAccess: "full-access",
    commands: { setMode: note("setMode"), setAccess: note("setAccess"), start: note("start") },
    ...some,
  });
  return { sent, result, names: sent.map(([name]) => name) };
};

it("sends one command with everything, and nothing else when that fails", async () => {
  const some = {
    config: mac({ planBuild: true }),
    access: "approval-required",
    pickedAccess: "full-access",
  } as const;
  for (const refuse of [null, "start"] as const) {
    const { sent, result } = await build(some, refuse);
    expect(result).toBe(refuse === null);
    expect(sent).toMatchObject([
      ["start", { sourceProposedPlan: { planId: "a", runtimeMode: "full-access" } }],
    ]);
  }
});

// From here on: a Mac with an older version.
it("turns Plan off, then builds this plan", async () => {
  const { sent, result } = await build({ startClean: true, note: "Gently" });
  expect(result).toBe(true);
  expect(sent).toMatchObject([
    ["setMode", "default"],
    [
      "start",
      {
        text: expect.stringMatching(/^PLEASE IMPLEMENT THIS PLAN:\n# Door\n[\s\S]*Gently$/),
        modelSelection: selection,
        interactionMode: "default",
        freshContext: true,
        sourceProposedPlan: { threadId: HERE, planId: "a" },
      },
    ],
  ]);
});

it("puts Plan back on when the building does not start", async () => {
  const { sent, result } = await build({}, "start");
  expect(result).toBe(false);
  expect(sent.at(-1)).toEqual(["setMode", "plan"]);
});

it("does not start while Plan is still on", async () => {
  expect(await build({}, "setMode")).toMatchObject({ result: false, names: ["setMode"] });
});

it("saves the access that was picked for the next turn first", async () => {
  const pickedAccess = "approval-required";
  const { sent, names } = await build({ pickedAccess });
  expect(names).toEqual(["setAccess", "setMode", "start"]);
  expect(sent[0]?.[1]).toBe(pickedAccess);
  expect((await build({ pickedAccess }, "setAccess")).names).toEqual(["setAccess"]);
});

it("puts the access back as it was when nothing starts", async () => {
  for (const refuse of ["start", "setMode"] as const) {
    const { sent, result } = await build({ access: "approval-required" }, refuse);
    expect(result).toBe(false);
    expect(sent.at(-1)).toEqual(["setAccess", "approval-required"]);
  }
});

it("starts one building for two taps", async () => {
  const [first, second] = await Promise.all([build(), build()]);
  expect(first.result).toBe(true);
  expect(second).toMatchObject({ result: false, sent: [] });
  expect((await build()).result).toBe(true);
});
