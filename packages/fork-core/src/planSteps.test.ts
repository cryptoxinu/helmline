import { describe, expect, it } from "vite-plus/test";

import { planSteps } from "./planSteps.ts";

const ids = (markdown: string) => planSteps(markdown).map(({ id }) => id);

describe("the steps of a plan", () => {
  it("are its numbered list, each with its first line", () => {
    expect(planSteps("# Plan\n1. **Add** the `client`:\n   more\n2. Switch [reads](x.ts)")).toEqual(
      [
        { id: "1", title: "Add the client" },
        { id: "2", title: "Switch reads" },
      ],
    );
  });

  it("leave out nested numbers and code", () => {
    expect(ids("1. One\n   1. inner\n   2. inner\n```\n3. code\n```\n2. Two")).toEqual(["1", "2"]);
  });

  it("are the longest list when there are several", () => {
    expect(ids("1. a\n2. b\n3. c\n\n## Open questions\n1. x\n2. y")).toEqual(["1", "2", "3"]);
  });

  it("are the parts when the plan has numbered parts", () => {
    expect(planSteps("## Phase 1: Mac\n1. a\n2. b\n## Phase 2: phone\n1. c")).toEqual([
      { id: "1", title: "Phase 1: Mac" },
      { id: "2", title: "Phase 2: phone" },
    ]);
  });

  it("are the outer parts when parts hold parts", () => {
    const nested = "## Phase 1\n### Step 1: a\n### Step 2: b\n## Phase 2\n### Step 1: c";
    expect(ids(nested)).toEqual(["1", "2"]);
    expect(ids("# Plan\n## Phase 1: only\n### Step 1: a\n### Step 2: b")).toEqual(["1", "2"]);
  });

  it("each have a number of their own", () => {
    expect(ids("### Step 1.1: a\n### Step 1.2: b\n### Step 2.1: c")).toEqual(["1.1", "1.2", "2.1"]);
    expect(ids("## Step 1: a\n## Step 1: b")).toEqual([]);
  });

  it("are none when there is nothing to choose", () => {
    expect(ids("1. Only this")).toEqual([]);
    expect(ids("Just change the colour.")).toEqual([]);
  });
});
