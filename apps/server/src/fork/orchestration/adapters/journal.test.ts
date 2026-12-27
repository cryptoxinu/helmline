import { it, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { checkpoint, capacity } from "./journal.ts";
import { brief } from "../brief.ts";
const plan = {
  goal: "Ship",
  next: "review",
  decisions: "",
  paused: false,
  tasks: [{ id: "one", title: "Build", paths: ["a"], status: "running" as const, attempts: 1 }],
};
it.effect("isolates plans, reserves writes across threads and rejects stale revisions", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped();
    const save = { revision: 0, plan };
    expect(checkpoint(root, "a", save)).toMatchObject({ revision: 1 });
    expect(checkpoint(root, "a", save)).toMatchObject({ conflict: true });
    expect(checkpoint(root, "b", {})).toMatchObject({ plan: null });
    expect(checkpoint(root, "b", save)).toMatchObject({ conflict: true });
    expect(brief("continue", true)).toContain("orchestration_plan");
    expect(brief("continue without agents", true)).toBe("");
  }).pipe(Effect.provide(NodeServices.layer)),
);
it("backs off on a busy Mac", () => {
  expect(capacity(16, 128 * 1024 ** 3, 16 * 1024 ** 3, 18).availableSlots).toBe(0);
});
