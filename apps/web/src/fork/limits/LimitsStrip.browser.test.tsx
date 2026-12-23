import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import type { LimitedAccount } from "./contract";
import { LimitsStrip } from "./LimitsStrip";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const app = vi.hoisted(() => ({
  accounts: [] as ReadonlyArray<unknown>,
  openUsage: vi.fn(),
}));
vi.mock("../adapters/accounts", () => ({
  useLimitedAccounts: () => app.accounts,
  useMinute: () => NOW,
}));
vi.mock("../adapters/navigation", () => ({ useOpenUsage: () => app.openUsage }));

const account = (name: string, usedPercent: number): LimitedAccount => ({
  key: name,
  driver: "claudeAgent",
  name,
  windows: [{ label: "Weekly", usedPercent, resetsAt: NOW + 3 * 3_600_000 }],
});

const show = (accounts: ReadonlyArray<LimitedAccount>) => {
  app.accounts = accounts;
  return render(
    <div style={{ width: 240 }}>
      <LimitsStrip />
    </div>,
  );
};

beforeEach(() => app.openUsage.mockClear());

it("shows what is left on each account and opens the usage page", async () => {
  await using _screen = await show([account("Work", 38), account("Home", 100)]);
  await expect.element(page.getByText("62% left")).toBeVisible();
  await expect.element(page.getByText("Back in 3 h")).toBeVisible();
  await userEvent.click(page.getByRole("button"));
  expect(app.openUsage).toHaveBeenCalledOnce();
});

it("keeps its size with a long name and many accounts", async () => {
  const names = ["A very long account name that does not fit", "B", "C", "D", "E", "F", "G"];
  await using _screen = await show(names.map((name) => account(name, 10)));
  await expect.element(page.getByText("2 more")).toBeVisible();
  const strip = page.getByRole("button").element();
  expect(strip.scrollWidth).toBeLessThanOrEqual(strip.clientWidth);
});

it("takes no space without accounts that have limits", async () => {
  await using _screen = await show([]);
  expect(page.getByRole("button").elements()).toHaveLength(0);
});
