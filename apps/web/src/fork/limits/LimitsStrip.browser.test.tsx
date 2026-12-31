import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import type { LimitedAccount } from "@t3tools/fork-core/limits";
import { AccountList } from "./LimitsStrip";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const account = (name: string, usedPercent: number): LimitedAccount => ({
  key: name,
  driver: "claudeAgent",
  name,
  windows: [{ label: "Weekly", kind: "weekly", usedPercent, resetsAt: NOW + 3 * 3_600_000 }],
});
const session = { label: "Session", kind: "session", usedPercent: 1, resetsAt: null } as const;

const show = (accounts: ReadonlyArray<LimitedAccount>, onOpen = () => {}) =>
  render(
    <div style={{ width: 240 }}>
      <AccountList accounts={accounts} now={NOW} onOpen={onOpen} />
    </div>,
  );

it("shows what is left on each account and opens the usage page", async () => {
  const onOpen = vi.fn();
  await using _screen = await show([account("Work", 38), account("Home", 100)], onOpen);
  await expect.element(page.getByText("62%")).toBeVisible();
  await expect.element(page.getByText("Back in 3 h")).toBeVisible();
  await userEvent.click(page.getByRole("button"));
  expect(onOpen).toHaveBeenCalledOnce();
});

it("keeps its size with a long name and many accounts", async () => {
  const names = ["A very long account name that does not fit", "B", "C", "D", "E", "F", "G"];
  await using _screen = await show(names.map((name) => account(name, 10)));
  await expect.element(page.getByText("90%").nth(6)).toBeInTheDocument();
  const strip = page.getByRole("button").element();
  expect(strip.scrollWidth).toBeLessThanOrEqual(strip.clientWidth);
});

it("leaves room to tell accounts of one vendor apart", async () => {
  await using _screen = await show([
    account("Claude Research", 100),
    account("Claude Personal", 5),
  ]);
  for (const name of ["Claude Research", "Claude Personal"]) {
    const label = page.getByText(name).element();
    expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
  }
});

it("shows the short limit and the week side by side", async () => {
  const work = account("Work", 60);
  await using _screen = await show([{ ...work, windows: [session, ...work.windows] }]);
  await expect.element(page.getByText("5 h")).toBeVisible();
  const [short, week] = ["99%", "40%"].map((text) => page.getByText(text).element());
  expect(short!.getBoundingClientRect().right).toBeLessThan(week!.getBoundingClientRect().right);
});

it("names a limit of another length instead of calling it a week", async () => {
  const work = account("Work", 60);
  const month = { ...work.windows[0]!, label: "Monthly", kind: "other" } as const;
  await using _screen = await show([{ ...work, windows: [month] }]);
  await expect.element(page.getByText("40% left")).toBeVisible();
});

it("takes no space without accounts that have limits", async () => {
  await using _screen = await show([]);
  expect(page.getByRole("button").elements()).toHaveLength(0);
});
