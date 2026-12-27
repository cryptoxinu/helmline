import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";
import { CompanySwitchView } from "./CompanySwitch";
import { LimitBarView } from "./LimitBar";

const NOW = Date.UTC(2026, 0, 1, 12);
const notice = {
  company: "Claude",
  accounts: 3,
  firstBackAt: NOW + 3_600_000,
  model: "Maker Big 5",
};

it("says that all accounts are at their limit and goes on elsewhere with one click", async () => {
  const onAccept = vi.fn(async () => {});
  await render(<LimitBarView notice={notice} now={NOW} onAccept={onAccept} />);
  await expect.element(page.getByText("All 3 Claude accounts are at their limit")).toBeVisible();
  await expect.element(page.getByText(/The first one resets/)).toBeVisible();
  await page.getByRole("button", { name: "Continue with Maker Big 5" }).click();
  expect(onAccept).toHaveBeenCalledOnce();
});

it("offers nothing when no other model has room", async () => {
  const screen = await render(
    <LimitBarView notice={{ ...notice, model: null }} now={NOW} onAccept={async () => {}} />,
  );
  await expect.element(screen.getByText(/are at their limit/)).toBeVisible();
  expect(screen.getByRole("button").elements()).toHaveLength(0);
});

it("turns other companies on and off with one switch", async () => {
  const onChange = vi.fn();
  await render(<CompanySwitchView isOn={false} onChange={onChange} />);
  await page.getByRole("switch", { name: "Go on with another company's model" }).click();
  expect(onChange).toHaveBeenCalledWith(true);
});

it("keeps the headline and the reset readable in a narrow window", async () => {
  const screen = await render(
    <div style={{ width: 380 }}>
      <LimitBarView notice={notice} now={NOW} onAccept={async () => {}} />
    </div>,
  );
  const button = screen.getByRole("button").element().getBoundingClientRect();
  for (const words of [/are at their limit/, /The first one resets/]) {
    const text = screen.getByText(words).element();
    const box = text.getBoundingClientRect();
    expect(box.width).toBeGreaterThan(60);
    expect(box.right).toBeLessThanOrEqual(button.left);
  }
});
