import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ComponentProps } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import type { Builders } from "../adapters/plan";
import { PlanBarView } from "./PlanBar";

const builder = (model: string, label: string, account: string) => {
  const selection: ModelSelection = { instanceId: ProviderInstanceId.make(account), model };
  const levels = ["Low", "Medium", "High"].map((name) => ({ id: name.toLowerCase(), label: name }));
  const effort = { option: "effort", levels, chosen: "medium", usual: "medium" };
  return {
    key: model,
    label,
    account,
    selection,
    ready: true,
    effort,
    asked: null,
  };
};
const planner = builder("big", "Maker Big 5", "Work");
const other = builder("quick", "Maker Quick 5.6", "Home");
const buildersWith = (
  chosen: Builders["planner"],
  choose = () => {},
  chooseEffort: Builders["chooseEffort"] = () => {},
): Builders => {
  return {
    planner,
    usual: chosen,
    groups: [
      { account: "Work", builders: [planner] },
      { account: "Home", builders: [other] },
    ],
    needsUpdate: false,
    choose,
    chooseEffort,
  };
};
const plan = {
  id: "b",
  markdown: "# Plan\n\n1. Keep this\n2. Do b",
  turn: null,
  isSent: false,
  before: "# Plan\n\n1. Keep this\n2. Do a",
};
const ready = { kind: "ready", plan, waiting: 0 } as const;
const threadRef = { environmentId: EnvironmentId.make("mac"), threadId: ThreadId.make("t") };

type View = ComponentProps<typeof PlanBarView>;
const view = (some: Partial<View> = {}, width = 640) => (
  <div style={{ width, paddingTop: 320 }}>
    <PlanBarView
      threadRef={threadRef}
      bar={ready}
      builders={buildersWith(planner)}
      mayAct
      onBuild={async () => true}
      {...some}
    />
  </div>
);
const openMenu = () => userEvent.click(page.getByRole("button", { name: "Choose who builds" }));

it("builds with one tap and says who builds", async () => {
  const onBuild = vi.fn(async () => true);
  await using _screen = await render(view({ builders: buildersWith(other), onBuild }));
  await expect.element(page.getByText("Reply to change it")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Build with Maker Quick 5.6" }));
  expect(onBuild).toHaveBeenCalledExactlyOnceWith("");
});

it("lets you choose another builder", async () => {
  const choose = vi.fn();
  await using _screen = await render(view({ builders: buildersWith(planner, choose) }));
  await openMenu();
  await userEvent.click(page.getByRole("menuitem", { name: "Home" }));
  await userEvent.click(page.getByRole("menuitemcheckbox", { name: /Maker Quick 5.6/ }));
  expect(choose).toHaveBeenCalledWith(other);
});

it("lets you choose how hard the builder thinks, and says so on the button", async () => {
  const chooseEffort = vi.fn();
  const harder = { ...other, asked: "High", effort: { ...other.effort, chosen: "high" } };
  const builders = buildersWith(harder, undefined, chooseEffort);
  await using _screen = await render(view({ builders }));
  await expect
    .element(page.getByRole("button", { name: "Build with Maker Quick 5.6 (High)" }))
    .toBeVisible();
  await openMenu();
  await userEvent.click(page.getByRole("menuitem", { name: /Effort/ }));
  await expect
    .element(page.getByRole("menuitemcheckbox", { name: "High" }))
    .toHaveAttribute("aria-checked", "true");
  await userEvent.click(page.getByRole("menuitemcheckbox", { name: /Low/ }));
  expect(chooseEffort).toHaveBeenCalledWith("low");
});

it("sends your note along, and keeps it when the building does not start", async () => {
  const onBuild = vi.fn(async () => false);
  await using _screen = await render(view({ onBuild }));
  await openMenu();
  await userEvent.click(page.getByRole("menuitem", { name: /Add a note/ }));
  await userEvent.fill(page.getByRole("textbox"), "use a crew");
  const start = page.getByRole("dialog").getByRole("button", { name: "Build" });
  await userEvent.click(start);
  expect(onBuild).toHaveBeenCalledExactlyOnceWith("use a crew");
  await expect.element(page.getByRole("textbox")).toHaveValue("use a crew");
  onBuild.mockResolvedValue(true);
  await userEvent.click(start);
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

it("shows the plan and what changed in it, and builds from there", async () => {
  const onBuild = vi.fn(async () => true);
  await using _screen = await render(view({ onBuild }));
  await userEvent.click(page.getByRole("button", { name: "Open" }));
  await expect.element(page.getByText("Do b")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "What changed" }));
  await expect.element(page.getByText("Added: 2. Do b")).toBeVisible();
  await expect.element(page.getByText("Removed: 2. Do a")).toBeVisible();
  await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Build" }));
  expect(onBuild).toHaveBeenCalledExactlyOnceWith("");
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

it("has nothing to compare for a first plan", async () => {
  const bar = { ...ready, plan: { ...plan, before: null } };
  await using _screen = await render(view({ bar }));
  await userEvent.click(page.getByRole("button", { name: "Open" }));
  await expect.element(page.getByText("Do b")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "What changed" })).not.toBeInTheDocument();
});

it("does not build with a model that cannot, and lets you choose another", async () => {
  const builders = buildersWith({ ...planner, ready: false });
  await using _screen = await render(view({ builders }));
  await expect.element(page.getByRole("button", { name: "Build", exact: true })).toBeDisabled();
  await expect.element(page.getByText("Its model cannot build now")).toBeVisible();
  await openMenu();
  await expect.element(page.getByRole("menuitem", { name: "Home" })).toBeVisible();
});

it("asks for an update when the Mac is too old to build in one step", async () => {
  const builders = { ...buildersWith(planner), needsUpdate: true };
  await using _screen = await render(view({ builders }));
  await expect.element(page.getByText("Update Helmline on the Mac to build")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Build", exact: true })).toBeDisabled();
  await expect.element(page.getByRole("button", { name: "Choose who builds" })).toBeDisabled();
});

it("lets your waiting message go first, also while the plan is open", async () => {
  await using screen = await render(view());
  await userEvent.click(page.getByRole("button", { name: "Open" }));
  const start = page.getByRole("dialog").getByRole("button", { name: "Build" });
  await expect.element(start).toBeEnabled();
  await screen.rerender(view({ bar: { ...ready, waiting: 1 } }));
  await expect.element(start).toBeDisabled();
  await expect.element(page.getByText("Your waiting message goes first")).toBeInTheDocument();
});

it("keeps Build in view when the window is narrow", async () => {
  await using _screen = await render(view({ builders: buildersWith(other) }, 340));
  const build = page.getByRole("button", { name: /^Build with/ }).element();
  expect(build.getBoundingClientRect().right).toBeLessThanOrEqual(340);
});
