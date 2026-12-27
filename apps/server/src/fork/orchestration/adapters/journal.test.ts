import { buildOrder } from "@t3tools/fork-core/planBuild";
import { it, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { checkpoint, capacity } from "./journal.ts";
import { coordination } from "./resume.ts";

const session = {
  run: { id: "run", providerThreadId: "a", modelSelection: { model: "opus" } },
  runs: [],
  pending: false,
};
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
    expect(coordination(root, "a", "continue", false, session)).toContain("orchestration_plan");
    expect(coordination(root, "a", "continue without agents", true, session)).toBe("");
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

it.effect("keeps running claims intact while allowing one delegate receipt and pause", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const worker = { ...plan.tasks[0]!, owner: "worker" };
    checkpoint(root, "a", { revision: 0, plan });
    expect(
      checkpoint(root, "a", { revision: 1, patch: { tasks: [worker], paused: true } }),
    ).toMatchObject({ revision: 2 });
    for (const tasks of [
      [],
      [plan.tasks[0]!],
      [{ ...worker, model: "new" }],
      [{ ...worker, paths: [] }],
      [{ ...worker, owner: "other" }],
      [{ ...worker, status: "pending" as const }],
    ]) {
      expect(checkpoint(root, "a", { revision: 2, plan: { ...plan, tasks } })).toMatchObject({
        conflict: true,
        revision: 2,
      });
    }
    expect(() =>
      checkpoint(root, "a", { revision: 2, patch: { tasks: [worker, worker] } }),
    ).toThrow("Duplicate task");
    expect(checkpoint(root, "a", {})).toMatchObject({ revision: 2, plan: { tasks: [worker] } });
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("checks direct claims against dependencies and supplied model slots and quota", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const worker = { ...plan.tasks[0]!, model: "m" };
    for (const models of [
      [],
      [{ id: "m", remaining: 0 }],
      [{ id: "m", remaining: null, slots: 0 }],
      [{ id: "other", remaining: 100 }],
    ]) {
      expect(
        checkpoint(root, "a", { revision: 0, plan: { ...plan, tasks: [worker] }, models }),
      ).toMatchObject({ conflict: true, revision: 0 });
    }
    expect(
      checkpoint(root, "a", {
        revision: 0,
        plan: { ...plan, tasks: [{ ...worker, dependsOn: ["missing"] }] },
      }),
    ).toMatchObject({ conflict: true });
    const pending = { ...worker, status: "pending" as const, attempts: 0, dependsOn: ["missing"] };
    checkpoint(root, "a", { revision: 0, plan: { ...plan, tasks: [pending] } });
    expect(checkpoint(root, "a", { revision: 1, patch: { tasks: [worker] } })).toMatchObject({
      conflict: true,
    });
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("preserves failed launch counts across recovery and only admits a single retry", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const first = plan.tasks[0]!;
    const failed = { ...first, status: "failed" as const };
    const patch = (revision: number, worker: typeof first | typeof failed) =>
      checkpoint(root, "a", { revision, patch: { tasks: [worker] } });
    checkpoint(root, "a", { revision: 0, plan });
    expect(patch(1, { ...failed, attempts: 0 })).toMatchObject({ conflict: true });
    expect(patch(1, failed)).toMatchObject({ revision: 2 });
    expect(patch(2, first)).toMatchObject({ conflict: true });
    expect(patch(2, { ...first, attempts: 2 })).toMatchObject({ revision: 3 });
    expect(patch(3, { ...failed, attempts: 2 })).toMatchObject({ revision: 4 });
    expect(patch(4, { ...first, attempts: 3 })).toMatchObject({ conflict: true });
    expect(patch(4, failed)).toMatchObject({ conflict: true });
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("rejects a readable snapshot filed under the wrong thread", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped();
    checkpoint(root, "a", { revision: 0, plan });
    const folder = root + "/orchestration";
    const [name] = yield* fs.readDirectory(folder);
    yield* fs.writeFileString(
      folder + "/" + name,
      JSON.stringify({ thread: "b", revision: 1, plan }),
    );
    expect(() => checkpoint(root, "a", {})).toThrow();
    expect(coordination(root, "a", "continue", false, session)).toContain("unreadable");
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("requires a returning parent to reconcile a reclaimed path before updating", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    checkpoint(root, "a", { revision: 0, plan });
    checkpoint(root, "b", { revision: 0, plan }, "default", new Map([["a", 1]]));
    expect(checkpoint(root, "a", { revision: 1, patch: { next: "resume" } })).toMatchObject({
      conflict: true,
    });
    expect(
      checkpoint(root, "a", {
        revision: 1,
        patch: { tasks: [{ ...plan.tasks[0]!, status: "failed" }] },
      }),
    ).toMatchObject({ revision: 2 });
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("does not reuse a failed delegate receipt for another attempt", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const failed = { ...plan.tasks[0]!, owner: "original", status: "failed" as const };
    checkpoint(root, "a", { revision: 0, plan: { ...plan, tasks: [failed] } });
    expect(
      checkpoint(root, "a", {
        revision: 1,
        patch: { tasks: [{ ...failed, status: "running", attempts: 2 }] },
      }),
    ).toMatchObject({ conflict: true });
    expect(
      checkpoint(root, "a", {
        revision: 1,
        patch: { tasks: [{ ...plan.tasks[0]!, attempts: 2 }] },
      }),
    ).toMatchObject({ revision: 2 });
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("prevents reattaching a spent receipt after a separate retry claim", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const failed = { ...plan.tasks[0]!, owner: "old", status: "failed" as const };
    checkpoint(root, "a", { revision: 0, plan: { ...plan, tasks: [failed] } });
    const retry = { ...plan.tasks[0]!, attempts: 2 };
    checkpoint(root, "a", { revision: 1, patch: { tasks: [retry] } });
    const attach = (owner: string) =>
      checkpoint(root, "a", { revision: 2, patch: { tasks: [{ ...retry, owner }] } });
    expect(attach("old")).toMatchObject({ conflict: true });
    expect(attach("new")).toMatchObject({ revision: 3 });
  }).pipe(Effect.provide(NodeServices.layer)),
);
it.effect("preserves attempt history on plan replacement", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const failed = { ...plan.tasks[0]!, status: "failed" as const };
    checkpoint(root, "a", { revision: 0, plan: { ...plan, tasks: [failed] } });
    expect(checkpoint(root, "a", { revision: 1, plan: { ...plan, tasks: [] } })).toMatchObject({
      conflict: true,
    });
  }).pipe(Effect.provide(NodeServices.layer)),
);
it.effect(
  "keeps the coordinator on resume when completion evidence has an invalid dependency",
  () =>
    Effect.gen(function* () {
      const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
      const done = { ...plan.tasks[0]!, status: "completed" as const, evidence: "checked" };
      checkpoint(root, "a", {
        revision: 0,
        plan: { ...plan, tasks: [{ ...done, dependsOn: ["one"] }] },
      });
      expect(coordination(root, "a", "continue", false, session)).toContain("orchestration_plan");
      checkpoint(root, "a", { revision: 1, patch: { tasks: [done] } });
      expect(coordination(root, "a", "continue", false, session)).toBe("");
    }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("issues a stable local launch key bound to the live claim and its attempt", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const task = { ...plan.tasks[0]!, model: "instance/vendor/model" };
    const first = checkpoint(root, "a", { revision: 0, plan: { ...plan, tasks: [task] } });
    expect(first).toHaveProperty("launches");
    if (!first.launches) throw new Error("missing claim");
    const key = first.launches[0]!.clientRequestId;
    expect(first.launches[0]).toMatchObject({
      target: { providerInstanceId: "instance", model: "vendor/model" },
    });
    expect(key).toMatch(/^coord:/);
    expect(checkpoint(root, "a", {})).toMatchObject({ launches: first.launches });
    expect(checkpoint(root, "a", { revision: 1, patch: { paused: true } })).toMatchObject({
      launches: [],
    });
    checkpoint(root, "a", {
      revision: 2,
      patch: { paused: false, tasks: [{ ...task, status: "failed" }] },
    });
    const next = checkpoint(root, "a", {
      revision: 3,
      patch: { tasks: [{ ...task, attempts: 2 }] },
    });
    expect(next).toMatchObject({ revision: 4 });
    expect(next).not.toMatchObject({ launches: first.launches });
  }).pipe(Effect.provide(NodeServices.layer)),
);
