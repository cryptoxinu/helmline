import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import { AccountFinder } from "./FindAccounts";

const work = { label: "Work", path: "/Volumes/Home/.claude-work" };
const home = { label: "Home", path: "/Volumes/Home/.claude-home" };
const press = (name: string) => userEvent.click(page.getByRole("button", { name }));

it("looks only when asked, and an added account leaves the list", async () => {
  const find = vi.fn(async () => [work, home]);
  const add = vi.fn(async () => true);
  await using _screen = await render(<AccountFinder program="Claude" find={find} add={add} />);
  expect(find).not.toHaveBeenCalled();
  await press("Find accounts");
  await press("Add Work");
  expect(add).toHaveBeenCalledWith(work);
  await expect.element(page.getByText(work.path)).not.toBeInTheDocument();
  await press("Add Home");
  await expect.element(page.getByText("All of them are added.")).toBeVisible();
});

it("says so when there are none and when the Mac does not answer", async () => {
  const find = vi.fn<() => Promise<[] | null>>().mockResolvedValueOnce(null).mockResolvedValue([]);
  await using _screen = await render(
    <AccountFinder program="Claude" find={find} add={async () => true} />,
  );
  await press("Find accounts");
  await expect.element(page.getByText("Your Mac did not answer. Try again.")).toBeVisible();
  await press("Look again");
  await expect.element(page.getByText(/No others found/)).toBeVisible();
});

it("keeps an account that could not be added", async () => {
  await using _screen = await render(
    <AccountFinder program="Claude" find={async () => [work]} add={async () => false} />,
  );
  await press("Find accounts");
  await press("Add Work");
  await expect.element(page.getByText("Could not be added. Try again.")).toBeVisible();
  await expect.element(page.getByText(work.path)).toBeVisible();
});
