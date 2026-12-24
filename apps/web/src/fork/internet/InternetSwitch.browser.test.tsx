import { type InternetAccess, USUAL_MS } from "@t3tools/fork-core/internet";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import { InternetRow } from "./InternetSwitch";

const NOW = Date.parse("2026-12-24T12:00:00Z");

const show = (access: InternetAccess, onChange = (_length: number | null) => {}) =>
  render(
    <div style={{ width: 640 }}>
      <InternetRow access={access} now={NOW} onChange={onChange} />
    </div>,
  );

it("is off at first, and turns itself off after eight hours once it is on", async () => {
  const onChange = vi.fn();
  await using _screen = await show({ until: null, state: "closed" }, onChange);
  await expect.element(page.getByText("Off. Needs the Tailscale app.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Change time" })).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("switch"));
  expect(onChange).toHaveBeenLastCalledWith(USUAL_MS);
});

it("turns off at once, and takes another time", async () => {
  const onChange = vi.fn();
  await using _screen = await show({ until: NOW + 60_000, state: "open" }, onChange);
  await expect.element(page.getByText(/^On until /)).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Change time" }));
  await userEvent.click(page.getByRole("menuitem", { name: "1 hour from now" }));
  expect(onChange).toHaveBeenLastCalledWith(3_600_000);
  await userEvent.click(page.getByRole("switch"));
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("says why it cannot open", async () => {
  await using _screen = await show({ until: NOW + 60_000, state: "notAllowed" });
  await expect.element(page.getByText(/does not allow Funnel/)).toBeVisible();
});
