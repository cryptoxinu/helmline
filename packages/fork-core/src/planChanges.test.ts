import { describe, expect, it } from "vite-plus/test";

import { hasChanges, planChanges, readable } from "./planChanges.ts";

const marked = (older: string, newer: string) =>
  planChanges(older, newer)?.map(
    ({ kind, text }) => `${kind === "same" ? " " : kind === "added" ? "+" : "-"}${text}`,
  );

describe("what a new version changed", () => {
  it("is nothing for the same text, also with other spaces at the ends", () => {
    const lines = planChanges("one\ntwo", "one  \ntwo\n");
    expect(lines?.map(({ kind }) => kind)).toEqual(["same", "same"]);
    expect(hasChanges(lines ?? [])).toBe(false);
  });

  it("shows a replaced line as the old one and then the new one", () => {
    expect(marked("a\nb\nc", "a\nB\nc")).toEqual([" a", "-b", "+B", " c"]);
  });

  it("shows a line that was added at the end, and one that was taken out", () => {
    expect(marked("a", "a\nb")).toEqual([" a", "+b"]);
    expect(marked("a\nb", "a")).toEqual([" a", "-b"]);
  });

  it("shows a moved line where it was and where it is", () => {
    expect(marked("a\nb\nc", "b\nc\na")).toEqual(["-a", " b", " c", "+a"]);
  });

  it("takes everything as new when there was nothing", () => {
    expect(marked("", "a\nb")).toEqual(["+a", "+b"]);
  });

  it("does not count an empty line as a change", () => {
    expect(hasChanges(planChanges("a\nb", "a\n\nb") ?? [])).toBe(false);
  });

  it("does not compare very long plans", () => {
    expect(planChanges("a", "b\n".repeat(2001) + "c")).toBeNull();
  });
});

it("shows a line without the marks of its layout", () => {
  expect(readable("## The `client`")).toEqual({ text: "The client", isHeading: true });
  expect(readable("  - **Compare** both")).toEqual({ text: "  • Compare both", isHeading: false });
  expect(readable("2. Read a_b")).toEqual({ text: "2. Read a_b", isHeading: false });
});
