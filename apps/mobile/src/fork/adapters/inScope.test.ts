import { expect, it } from "vite-plus/test";
import { isIn } from "./inScope";

it("keeps to one Mac and one project, for threads and unsent messages alike", () => {
  const shop = { environmentId: "mac", projectId: "shop" };
  const blog = { environmentId: "mac", projectId: "blog" };
  const other = { environmentId: "mini", projectId: "shop" };
  const all = [shop, blog, other];
  expect(all.filter(isIn(null, null))).toEqual(all);
  expect(all.filter(isIn("mac", null))).toEqual([shop, blog]);
  expect(all.filter(isIn(null, [shop]))).toEqual([shop]);
  expect(all.filter(isIn(null, []))).toEqual([]);
});
