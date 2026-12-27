import { checkLaunch } from "./launch.ts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { checkpoint } from "./journal.ts";
import { idleOwners } from "./claims.ts";

const plan = {
  goal: "Ship",
  next: "review",
  decisions: "",
  paused: false,
  tasks: [{ id: "t", title: "Build", attempts: 1, status: "running" as const }],
};
function service(activity: (id: string) => Partial<OrchestrationV2ThreadShell> | null) {
  return {
    getThreadShell: (id: ThreadId) => {
      const fields = activity(id);
      return Effect.succeed(
        fields &&
          ({
            activeRunId: null,
            pendingRuntimeRequest: null,
            status: "idle",
            ...fields,
          } as OrchestrationV2ThreadShell),
      );
    },
    listAppOwnedChildThreadIds: (id: ThreadId) =>
      Effect.succeed(
        (id === "parent" ? ["child"] : id === "child" ? ["nested"] : []).map((child) =>
          ThreadId.make(child),
        ),
      ),
  };
}

it.effect("protects queued and nested workers and recovers fully idle reservations", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    checkpoint(root, "parent", { revision: 0, plan });
    for (const [id, activity] of [
      ["child", { status: "queued" }],
      [
        "child",
        {
          pendingRuntimeRequest: {} as NonNullable<
            OrchestrationV2ThreadShell["pendingRuntimeRequest"]
          >,
        },
      ],
      ["parent", { handoffBlocked: true }],
      ["nested", { runningSubagentCount: 1 }],
      ["nested", { activityRunStatus: "starting" }],
      ["child", { status: "waiting" }],
    ] as const) {
      const idle = yield* idleOwners(
        root,
        "other",
        service((key) => (key === id ? activity : {})),
      );
      expect(idle.has("parent")).toBe(false);
    }
    const idle = yield* idleOwners(
      root,
      "other",
      service(() => null),
    );
    expect(idle.get("parent")).toBe(1);
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("rechecks the parent after walking its children", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    checkpoint(root, "parent", { revision: 0, plan });
    let reads = 0;
    const idle = yield* idleOwners(
      root,
      "other",
      service((id) => (id === "parent" && ++reads > 1 ? { status: "running" } : {})),
    );
    expect(idle.has("parent")).toBe(false);
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("checks the exact target, pause and reclaimed scopes at dispatch", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const model = { instanceId: "instance", model: "model" };
    const input = {
      revision: 0,
      plan: { ...plan, tasks: [{ ...plan.tasks[0]!, model: "instance/model" }] },
    };
    const result = checkpoint(root, "a", input);
    const key = result.launches?.[0]?.clientRequestId;
    if (!key) throw new Error("missing key");
    const check = (id = key, target = model) =>
      Effect.isSuccess(
        checkLaunch(
          root,
          "a",
          "default",
          id,
          target,
          service(() => ({ status: "running" })),
        ),
      );
    expect(yield* check()).toBe(true);
    expect(yield* check("coord:missing")).toBe(false);
    expect(yield* check(key, { ...model, instanceId: "other" })).toBe(false);
    checkpoint(root, "a", { revision: 1, patch: { paused: true } });
    expect(yield* check()).toBe(false);
    checkpoint(root, "a", { revision: 2, patch: { paused: false } });
    expect(yield* check()).toBe(true);
    expect(checkpoint(root, "b", input, "default", new Map([["a", 3]]))).toMatchObject({
      revision: 1,
    });
    expect(yield* check()).toBe(false);
  }).pipe(Effect.provide(NodeServices.layer)),
);
