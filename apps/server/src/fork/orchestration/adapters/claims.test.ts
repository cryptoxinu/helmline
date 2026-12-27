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
