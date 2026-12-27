import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { NO_WORK, planVersions } from "@t3tools/fork-core/plan";
import { buildWith, NO_EXTRAS } from "@t3tools/fork-core/planBuild";
import type { ComponentProps } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import type { Builders } from "../adapters/plan";
import { BuildingBar, PlanBarView } from "./PlanBar";
import { PlanReader, type PlanReaderProps } from "./PlanReader";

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
    fitsThread: true,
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
    chooseEffort,
  };
};
const versions = planVersions(
  ["a", "b"].map((id) => ({
    id,
    status: "active",
    turn: null,
    built: [],
    markdown: `# Plan\n\n1. Keep this\n2. Do ${id}`,
  })),
  ["a", "b"],
);
const ready = { kind: "ready", plan: versions[1]!, parts: null, canReply: true } as const;

type OnBuild = ComponentProps<typeof PlanBarView>["onBuild"];
const taken: OnBuild = async () => true;
const show = (builders: Builders, onBuild = taken, width = 640) =>
  render(
    <div style={{ width, paddingTop: 320 }}>
      <PlanBarView bar={ready} builders={builders} mayAct onRead={() => {}} onBuild={onBuild} />
    </div>,
  );

it("builds with one tap and says who builds", async () => {
  const onBuild = vi.fn(taken);
  await using _screen = await show(buildersWith(other), onBuild);
  await expect.element(page.getByText("Version 2")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Build with Maker Quick 5.6" }));
  expect(onBuild).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ startClean: true, newThread: false }),
    NO_EXTRAS,
  );
});

it.each([
  ["Orchestrate with agents", true],
  ["Build directly", false],
] as const)("starts %s with the chosen builder", async (name, orchestrate) => {
  const onBuild = vi.fn(taken);
  const builders = buildersWith(other);
  await using _screen = await show(builders, onBuild);
  await userEvent.click(page.getByRole("button", { name: "Choose who builds and where" }));
  await userEvent.click(page.getByRole("menuitem", { name }));
  expect(onBuild).toHaveBeenCalledExactlyOnceWith(builders.usual, { ...NO_EXTRAS, orchestrate });
});

it("lets you choose how hard the builder thinks, and says so on the button", async () => {
  const chooseEffort = vi.fn();
  const harder = { ...other, asked: "High", effort: { ...other.effort, chosen: "high" } };
  await using _screen = await show(buildersWith(harder, undefined, chooseEffort));
  await expect
    .element(page.getByRole("button", { name: "Build with Maker Quick 5.6 (High)" }))
    .toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Choose who builds and where" }));
  await userEvent.click(page.getByRole("menuitem", { name: /Effort/ }));
  await expect
    .element(page.getByRole("menuitemcheckbox", { name: "High" }))
    .toHaveAttribute("aria-checked", "true");
  await userEvent.click(page.getByRole("menuitemcheckbox", { name: /Low/ }));
  expect(chooseEffort).toHaveBeenCalledWith("low");
});

it("lets you choose another builder, a new thread and a note", async () => {
  const onBuild = vi.fn(taken);
  const choose = vi.fn();
  await using _screen = await show(buildersWith(planner, choose), onBuild);
  const more = page.getByRole("button", { name: "Choose who builds and where" });
  await userEvent.click(more);
  await userEvent.click(page.getByRole("menuitem", { name: "Home" }));
  await userEvent.click(page.getByRole("menuitemcheckbox", { name: /Maker Quick 5.6/ }));
  expect(choose).toHaveBeenCalledWith(other);

  await userEvent.click(more);
  await userEvent.click(page.getByRole("menuitem", { name: "Build in a new thread" }));
  expect(onBuild).toHaveBeenLastCalledWith(expect.objectContaining({ newThread: true }), NO_EXTRAS);

  await userEvent.click(more);
  await userEvent.click(page.getByRole("menuitem", { name: /Add a note/ }));
  await userEvent.fill(page.getByRole("textbox"), "keep the old address");
  await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Build" }));
  expect(onBuild).toHaveBeenLastCalledWith(expect.anything(), {
    ...NO_EXTRAS,
    note: "keep the old address",
  });
});

it("builds only the steps you choose", async () => {
  const onBuild = vi.fn(taken);
  await using _screen = await show(buildersWith(planner), onBuild);
  await userEvent.click(page.getByRole("button", { name: "Choose who builds and where" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Choose steps…" }));
  await userEvent.click(page.getByRole("checkbox", { name: "2. Do b" }));
  await userEvent.click(page.getByRole("button", { name: "Build 1 step" }));
  expect(onBuild).toHaveBeenLastCalledWith(expect.anything(), {
    ...NO_EXTRAS,
    part: { steps: [{ id: "2", title: "Do b" }], done: [], isLast: false },
  });
});

it("keeps the chosen step when the plan is read again", async () => {
  const onBuild = vi.fn(taken);
  const notNow = { ...ready, canReply: false };
  const framed = (bar: ComponentProps<typeof PlanBarView>["bar"]) => (
    <div style={{ paddingTop: 320 }}>
      <PlanBarView
        bar={bar}
        builders={buildersWith(planner)}
        mayAct
        onRead={() => {}}
        onBuild={onBuild}
      />
    </div>
  );
  await using screen = await render(framed(ready));
  await expect.element(page.getByText("Reply to change it")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Choose who builds and where" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Choose steps…" }));
  await userEvent.click(page.getByRole("checkbox", { name: "2. Do b" }));
  await screen.rerender(framed(notNow));
  await expect.element(page.getByText("Reply to change it")).not.toBeInTheDocument();
  const start = page.getByRole("button", { name: "Build 1 step" });
  await screen.rerender(framed({ kind: "waiting", plan: versions[1]!, count: 1 }));
  await expect.element(start).toBeDisabled();
  await screen.rerender(framed(notNow));
  await expect.element(page.getByRole("checkbox", { name: "2. Do b" })).toBeChecked();
  await userEvent.click(page.getByRole("button", { name: "Build 1 step" }));
  expect(onBuild).toHaveBeenLastCalledWith(expect.anything(), {
    ...NO_EXTRAS,
    part: { steps: [{ id: "2", title: "Do b" }], done: [], isLast: false },
  });
});

it("keeps your note when the building does not start", async () => {
  const onBuild = vi.fn<OnBuild>(async () => false);
  await using _screen = await show(buildersWith(planner), onBuild);
  await userEvent.click(page.getByRole("button", { name: "Choose who builds and where" }));
  await userEvent.click(page.getByRole("menuitem", { name: /Add a note/ }));
  await userEvent.fill(page.getByRole("textbox"), "keep the old address");
  await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Build" }));
  expect(onBuild).toHaveBeenCalledOnce();
  await expect.element(page.getByRole("textbox")).toHaveValue("keep the old address");
});

it("offers the rest of a plan that is built in part", async () => {
  const rest = [{ id: "2", title: "Do b" }];
  const bar = { ...ready, parts: { total: 2, done: ["1"], rest } };
  const onBuild = vi.fn(taken);
  await using _screen = await render(
    <div style={{ paddingTop: 320 }}>
      <PlanBarView
        bar={bar}
        builders={buildersWith(planner)}
        mayAct
        onRead={() => {}}
        onBuild={onBuild}
      />
    </div>,
  );
  await expect.element(page.getByText("1 of 2 steps built")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Build the rest" }));
  expect(onBuild).toHaveBeenCalledWith(expect.anything(), {
    ...NO_EXTRAS,
    part: { steps: rest, done: ["1"], isLast: true },
  });
});

const showReader = (some: Partial<PlanReaderProps>) =>
  render(
    <PlanReader
      threadRef={{ environmentId: EnvironmentId.make("mac"), threadId: ThreadId.make("t") }}
      cwd={undefined}
      versions={versions}
      work={NO_WORK}
      startAt={versions[1]!}
      startWithChanges={false}
      builders={buildersWith(planner)}
      onBuild={async () => true}
      onChange={async () => true}
      onClose={() => {}}
      {...some}
    />,
  );

it("sends what should change from the open plan, and keeps the words when that fails", async () => {
  const onChange = vi.fn(async () => false);
  const onClose = vi.fn();
  await using _screen = await showReader({ onChange, onClose });
  await userEvent.fill(page.getByLabelText("What should change?"), "Keep the door ");
  // Building now would drop those words.
  await expect.element(page.getByRole("button", { name: "Build" })).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Send changes" }));
  expect(onChange).toHaveBeenCalledWith("Keep the door");
  expect(onClose).not.toHaveBeenCalled();
  await expect.element(page.getByLabelText("What should change?")).toHaveValue("Keep the door ");
  onChange.mockResolvedValue(true);
  await userEvent.click(page.getByRole("button", { name: "Send changes" }));
  await expect.poll(() => onClose.mock.calls.length).toBe(1);
});

it("keeps the words while the connection is gone", async () => {
  const reader = (builders: Builders | null) => (
    <PlanReader
      threadRef={{ environmentId: EnvironmentId.make("mac"), threadId: ThreadId.make("t") }}
      cwd={undefined}
      versions={versions}
      work={NO_WORK}
      startAt={versions[1]!}
      startWithChanges={false}
      builders={builders}
      onBuild={async () => true}
      onChange={async () => true}
      onClose={() => {}}
    />
  );
  await using screen = await render(reader(buildersWith(planner)));
  await userEvent.fill(page.getByLabelText("What should change?"), "Keep the door");
  await screen.rerender(reader(null));
  await expect.element(page.getByRole("button", { name: "Send changes" })).toBeDisabled();
  await screen.rerender(reader(buildersWith(planner)));
  await expect.element(page.getByLabelText("What should change?")).toHaveValue("Keep the door");
});

it("shows what a version changed, and builds the version that is open", async () => {
  const onBuild = vi.fn(async () => true);
  await using _screen = await showReader({ startWithChanges: true, onBuild });
  await expect.element(page.getByText("Added: 2. Do b")).toBeVisible();
  await expect.element(page.getByText("Removed: 2. Do a")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Version 1" }));
  // Only the newest version can be changed.
  await expect.element(page.getByLabelText("What should change?")).not.toBeInTheDocument();
  await expect.element(page.getByText("Do a")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Build" }));
  expect(onBuild).toHaveBeenCalledWith(versions[0], expect.anything(), NO_EXTRAS);
});

it("counts the steps while it is built", async () => {
  const progress = { done: 3, total: 7, step: "Switch reads" };
  const bar = { kind: "building", number: 2, progress, orchestrated: true } as const;
  await using _screen = await render(<BuildingBar bar={bar} onRead={() => {}} />);
  await expect.element(page.getByText("Orchestrating the plan")).toBeVisible();
  await expect.element(page.getByText("3 of 7 steps done · Now: Switch reads")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Open" })).toBeVisible();
});

it("keeps Build in view when the window is narrow", async () => {
  await using _screen = await show(buildersWith(other), undefined, 340);
  const build = page.getByRole("button", { name: /^Build with/ }).element();
  expect(build.getBoundingClientRect().right).toBeLessThanOrEqual(340);
});
