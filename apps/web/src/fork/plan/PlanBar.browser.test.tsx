import type { ModelSelection } from "@t3tools/contracts";
import { ProviderInstanceId } from "@t3tools/contracts";
import { buildWith, type PlanFacts, planVersions } from "@t3tools/fork-core/plan";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import type { Builders } from "../adapters/plan";
import { PlanBarView } from "./PlanBar";
import { PlanSwitch } from "./PlanButton";

const builder = (model: string, label: string, account: string) => {
  const selection: ModelSelection = { instanceId: ProviderInstanceId.make(account), model };
  return { key: model, label, account, selection, ready: true, fitsThread: true };
};
const planner = builder("big", "Maker Big 5", "Work");
const other = builder("quick", "Maker Quick 5.6", "Home");
const buildersWith = (chosen: Builders["planner"], choose = () => {}): Builders => {
  const how = { builder: chosen, planner, canStartClean: true };
  return {
    planner,
    usual: buildWith({ ...how, newThread: false }),
    elsewhere: buildWith({ ...how, newThread: true }),
    groups: [
      { account: "Work", builders: [planner] },
      { account: "Home", builders: [other] },
    ],
    choose,
  };
};
const versions = planVersions(
  ["a", "b"].map((id) => ({ id, status: "active", markdown: `# ${id}` })),
  ["a", "b"],
);
const ready = { kind: "ready", plan: versions[1]! } as const;

const show = (builders: Builders, onBuild = async () => {}, width = 640) =>
  render(
    <div style={{ width, paddingTop: 320 }}>
      <PlanBarView bar={ready} builders={builders} mayAct onBuild={onBuild} />
    </div>,
  );

it("builds with one tap and says who builds", async () => {
  const onBuild = vi.fn(async () => {});
  await using _screen = await show(buildersWith(other), onBuild);
  await expect.element(page.getByText("Version 2")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Build with Maker Quick 5.6" }));
  expect(onBuild).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ startClean: true, newThread: false }),
    "",
  );
});

it("lets you choose another builder, a new thread and a note", async () => {
  const onBuild = vi.fn(async () => {});
  const choose = vi.fn();
  await using _screen = await show(buildersWith(planner, choose), onBuild);
  const more = page.getByRole("button", { name: "Choose who builds and where" });
  await userEvent.click(more);
  await userEvent.click(page.getByRole("menuitem", { name: "Home" }));
  await userEvent.click(page.getByRole("menuitemcheckbox", { name: /Maker Quick 5.6/ }));
  expect(choose).toHaveBeenCalledWith(other);

  await userEvent.click(more);
  await userEvent.click(page.getByRole("menuitem", { name: "Build in a new thread" }));
  expect(onBuild).toHaveBeenLastCalledWith(expect.objectContaining({ newThread: true }), "");

  await userEvent.click(more);
  await userEvent.click(page.getByRole("menuitem", { name: /Add a note/ }));
  await userEvent.fill(page.getByRole("textbox"), "keep the old address");
  await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Build" }));
  expect(onBuild).toHaveBeenLastCalledWith(expect.anything(), "keep the old address");
});

it("keeps Build in view when the window is narrow", async () => {
  await using _screen = await show(buildersWith(other), undefined, 340);
  const build = page.getByRole("button", { name: /^Build with/ }).element();
  expect(build.getBoundingClientRect().right).toBeLessThanOrEqual(340);
});

const facts = (some: Partial<PlanFacts>): PlanFacts => ({
  mode: "default",
  canPlan: true,
  working: false,
  waiting: 0,
  versions: [],
  mayAct: true,
  connected: true,
  ...some,
});
const showSwitch = (some: Partial<PlanFacts>, onChange: (on: boolean) => void) =>
  render(
    <form>
      <div contentEditable suppressContentEditableWarning role="textbox" aria-label="Message">
        text
      </div>
      <PlanSwitch facts={facts(some)} size="sm" onChange={onChange} />
    </form>,
  );

it("turns Plan on with a click or with Shift+Tab in the message box", async () => {
  const onChange = vi.fn();
  await using _screen = await showSwitch({}, onChange);
  await userEvent.click(page.getByRole("button", { name: "Plan", pressed: false }));
  await userEvent.click(page.getByRole("textbox"));
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  expect(onChange.mock.calls).toEqual([[true], [true]]);
});

it("shows Plan as on, and holds still while a turn runs", async () => {
  const onChange = vi.fn();
  await using _screen = await showSwitch({ mode: "plan", working: true }, onChange);
  await userEvent.click(page.getByRole("button", { name: "Plan", pressed: true }), { force: true });
  expect(onChange).not.toHaveBeenCalled();
});
