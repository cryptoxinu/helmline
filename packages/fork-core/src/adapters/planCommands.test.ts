import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";

import { type BuildTurn, runBuild } from "./planCommands.ts";

const HERE = ThreadId.make("here");
const selection = { instanceId: ProviderInstanceId.make("work"), model: "big" };
const plan = { id: "a", markdown: "# Door", turn: null, isSent: false, before: null };

const build = async (isTaken = true) => {
  const sent: Array<BuildTurn> = [];
  const result = await runBuild({
    threadId: HERE,
    plan,
    selection,
    startClean: true,
    note: "Gently",
    access: "full-access",
    start: async (turn) => {
      sent.push(turn);
      return isTaken;
    },
  });
  return { sent, result };
};

it("sends one command with everything, and nothing else when that fails", async () => {
  for (const isTaken of [true, false]) {
    const { sent, result } = await build(isTaken);
    expect(result).toBe(isTaken);
    expect(sent).toEqual([
      {
        text: expect.stringMatching(/^PLEASE IMPLEMENT THIS PLAN:\n# Door\n[\s\S]*Gently$/),
        modelSelection: selection,
        runtimeMode: "full-access",
        interactionMode: "default",
        freshContext: true,
        sourceProposedPlan: { threadId: HERE, planId: "a", runtimeMode: "full-access" },
      },
    ]);
  }
});

it("starts one building for two taps", async () => {
  const [first, second] = await Promise.all([build(), build()]);
  expect(first.result).toBe(true);
  expect(second).toMatchObject({ result: false, sent: [] });
  expect((await build()).result).toBe(true);
});
