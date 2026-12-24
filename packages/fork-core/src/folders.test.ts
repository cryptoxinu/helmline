import { describe, expect, it } from "vite-plus/test";
import { furtherAccounts } from "./folders.ts";

const HOME = "/Volumes/Home";
const found = (names: ReadonlyArray<string>, taken: ReadonlyArray<string> = []) =>
  furtherAccounts({
    usual: ".tool",
    home: HOME,
    folders: names.map((name) => ({ name, path: `${HOME}/${name}` })),
    taken,
  });

describe("furtherAccounts", () => {
  it("names an account after its folder", () => {
    expect(found([".tool-work", ".tool_side_project", ".tool-2"])).toEqual([
      { label: "Work", path: `${HOME}/.tool-work` },
      { label: "Side Project", path: `${HOME}/.tool_side_project` },
      { label: "Account 2", path: `${HOME}/.tool-2` },
    ]);
  });

  it("leaves out the usual folder and other programs", () => {
    expect(found([".tool", ".toolbox", ".tool-", "tool-work"])).toEqual([]);
  });

  it("leaves out what is already an account, however its path was written", () => {
    expect(found([".tool-a", ".tool-b", ".tool-c"], ["~/.tool-a", `${HOME}/.tool-b/`])).toEqual([
      { label: "C", path: `${HOME}/.tool-c` },
    ]);
  });
});
