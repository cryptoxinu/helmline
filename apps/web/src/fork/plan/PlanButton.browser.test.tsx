import { NO_WORK, type PlanFacts } from "@t3tools/fork-core/plan";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import { PlanSwitch } from "./PlanButton";

const facts = (some: Partial<PlanFacts>): PlanFacts => ({
  mode: "default",
  canPlan: true,
  working: false,
  waiting: 0,
  versions: [],
  work: NO_WORK,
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
