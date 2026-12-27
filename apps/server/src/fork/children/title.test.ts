import { expect, it } from "vite-plus/test";
import { childTitle } from "./title.ts";

it.each([
  ["/root/launch_review", "Launch review"],
  ["/root/lead/nested-check", "Nested check"],
  ["/root", "Root"],
  ["", ""],
])("names the child at %j %j", (path, title) => {
  expect(childTitle(path)).toBe(title);
});
