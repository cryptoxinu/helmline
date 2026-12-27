import * as NodeModule from "node:module";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { act } from "react";
import { expect, it, vi } from "vite-plus/test";

import type { Builders } from "../adapters/plan";
import { type Offer, useNotePrompt } from "./notePrompt";

// Upstream names its tests with a page in its own settings; this one brings its own.
const { JSDOM } = NodeModule.createRequire(import.meta.url)("jsdom") as {
  readonly JSDOM: new () => { readonly window: Window };
};
const { window } = new JSDOM();
vi.stubGlobal("window", window);
vi.stubGlobal("document", window.document);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
const { createRoot } = await import("react-dom/client");

const buildersOf = (account: string): Builders => {
  const usual = {
    key: `${account} big`,
    label: "Big",
    account,
    selection: { instanceId: ProviderInstanceId.make(account), model: "big" },
    ready: true,
    effort: null,
    asked: null,
  };
  const choices = { choose: () => {}, chooseEffort: () => {} };
  return { planner: usual, usual, groups: [], needsUpdate: false, ...choices };
};

/** The bar with its prompt open; `show(null)` takes the bar away, as a turn that changes the plan does. */
async function openPrompt() {
  const built: Array<string | undefined> = [];
  const said: Array<string> = [];
  let answer = (_note: string) => {};
  let open = () => {};
  function Bar(offer: Offer) {
    open = useNotePrompt(offer, {
      ask: ({ onConfirm }) => {
        answer = onConfirm;
      },
      say: (_title, body) => said.push(body),
    });
    return null;
  }
  const first: Offer = {
    planId: "a",
    builders: buildersOf("home"),
    canBuild: true,
    label: "Build with Big",
    onBuild: (note) => built.push(note),
  };
  const root = createRoot(document.createElement("div"));
  const show = (some: Partial<Offer> | null) =>
    act(async () => root.render(some === null ? null : <Bar {...first} {...some} />));
  await show({});
  open();
  return { show, built, said, confirm: () => act(async () => answer("Gently")) };
}

it("builds with the note, also after the bar was drawn again", async () => {
  const { show, confirm, built, said } = await openPrompt();
  await show({ builders: buildersOf("home") });
  await confirm();
  expect(built).toEqual(["Gently"]);
  expect(said).toEqual([]);
});

it("does not build once the bar is gone because the plan is being changed", async () => {
  const { show, confirm, built, said } = await openPrompt();
  await show(null);
  await confirm();
  expect(built).toEqual([]);
  expect(said).toEqual(["The thread went on while you wrote. Your note was not sent."]);
});

it.each([
  ["another plan", { planId: "b" }],
  ["the same model of another account", { builders: buildersOf("work") }],
  ["a message that waits, or a lost connection", { canBuild: false }],
])("does not build with %s", async (_what, some) => {
  const { show, confirm, built, said } = await openPrompt();
  await show(some);
  await confirm();
  expect(built).toEqual([]);
  expect(said).toEqual(["Something changed while you wrote. Your note is kept."]);
});
