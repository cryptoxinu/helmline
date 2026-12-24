import { describe, expect, it } from "vite-plus/test";

import { dispatchModeNow } from "./dispatchMode";

const WRITTEN = "2026-12-23T12:00:00.000Z";
const mode = (dispatchMode: "steer" | "restart" | "queue" | undefined, asked: string | null) =>
  dispatchModeNow({ createdAt: WRITTEN, ...(dispatchMode && { dispatchMode }) }, asked);

describe("a message that waited on the phone", () => {
  it("still steers the turn it was written for", () => {
    expect(mode("steer", "2026-12-23T11:59:00.000Z")).toBe("steer");
    expect(mode("steer", null)).toBe("steer");
  });

  it("waits behind a turn that began since", () => {
    expect(mode("steer", "2026-12-23T12:01:00.000Z")).toBe("queue");
    expect(mode("restart", "2026-12-23T12:01:00.000Z")).toBe("queue");
  });

  it("keeps any other way of sending", () => {
    expect(mode("queue", "2026-12-23T12:01:00.000Z")).toBe("queue");
    expect(mode(undefined, "2026-12-23T12:01:00.000Z")).toBe("start");
  });
});
