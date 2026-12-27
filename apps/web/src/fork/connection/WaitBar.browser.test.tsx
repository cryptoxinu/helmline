import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";
import { WaitBarView } from "./WaitBar";

const NOW = Date.UTC(2026, 0, 1, 12);

it("says that the turn goes on by itself and when, and stops that with one click", async () => {
  const onStop = vi.fn(async () => {});
  await render(<WaitBarView at={NOW + 15 * 60_000} now={NOW} onStop={onStop} />);
  await expect.element(page.getByText("This turn was cut off")).toBeVisible();
  await expect.element(page.getByText(/It goes on by itself at .*15/)).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();
  expect(onStop).toHaveBeenCalledOnce();
});
