import { buildOrder } from "@t3tools/fork-core/planBuild";
import { it, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { checkpoint, capacity } from "./journal.ts";
import { coordination } from "./resume.ts";
import { brief } from "./brief.ts";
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
    expect(coordination(root, "a", "continue", false)).toContain("orchestration_plan");
    expect(coordination(root, "a", "continue without agents", true)).toBe("");
  }).pipe(Effect.provide(NodeServices.layer)),
);
it("backs off on a busy Mac", () => {
  expect(capacity(16, 128 * 1024 ** 3, 16 * 1024 ** 3, 18).availableSlots).toBe(0);
});

it.effect("updates one of hundreds of tasks and pauses without losing the other pages", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const tasks = Array.from({ length: 234 }, (_, i) => ({
      id: String(i),
      title: "Step " + i,
      status: "pending" as const,
    }));
    checkpoint(root, "p", { revision: 0, plan: { ...plan, tasks } });
    const updated = {
      ...tasks[230]!,
      status: "completed" as const,
      evidence: "targeted tests passed",
    };
    const result = checkpoint(root, "p", {
      revision: 1,
      patch: { tasks: [updated], paused: true },
      offset: 230,
    });
    expect(result).toMatchObject({
      revision: 2,
      total: 234,
      plan: { paused: true, tasks: [updated, ...tasks.slice(231)] },
      batch: null,
    });
    expect(checkpoint(root, "p", {})).toMatchObject({ revision: 2, total: 234, nextOffset: 20 });
    expect(checkpoint(root, "p", { revision: 1, patch: { paused: false } })).toMatchObject({
      conflict: true,
    });
  }).pipe(Effect.provide(NodeServices.layer)),
);
it("keeps a team's explicit choice when the plan describes solo behavior", () => {
  const text = buildOrder(
    { id: "a", status: "active", built: [], number: 1, turn: null, markdown: "Test solo mode" },
    { orchestrate: true, knowsTheTalk: false, note: "", part: null },
  ).text;
  expect(brief(text)).toContain("orchestration_plan");
});
it.effect("releases only the revision known to have no active parent or workers", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const input = { revision: 0, plan };
    checkpoint(root, "one", input);
    expect(checkpoint(root, "two", input, "default", new Map([["one", 0]]))).toMatchObject({
      conflict: true,
    });
    expect(checkpoint(root, "two", input, "default", new Map([["one", 1]]))).toMatchObject({
      revision: 1,
    });
  }).pipe(Effect.provide(NodeServices.layer)),
);
