import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { checkpoint } from "./journal.ts";
import { coordination } from "./resume.ts";

const opus = { providerThreadId: "a", modelSelection: { model: "opus" } };
const neon = { providerThreadId: "b", modelSelection: { model: "neon" } };
const codex = { providerThreadId: "c", modelSelection: { model: "codex" } };

it.effect("finds off-page work on switches in both directions without replaying plan content", () =>
  Effect.gen(function* () {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const tasks = Array.from({ length: 234 }, (_, i) => ({
      id: String(i),
      title: "private task",
      status: "pending" as const,
    }));
    const running = { ...tasks[230]!, status: "running" as const, attempts: 1 };
    const plan = {
      goal: "private goal",
      next: "private next",
      decisions: "",
      paused: false,
      tasks: tasks.map((task, i) => (i === 230 ? running : task)),
    };
    checkpoint(root, "thread", { revision: 0, plan });
    expect(
      checkpoint(root, "thread", {
        revision: 1,
        patch: { paused: true },
      }),
    ).toMatchObject({ revision: 2 });
    const prompt = (previous: typeof opus, run: typeof opus, text = "Check step 231") =>
      coordination(root, "thread", text, false, { previous, run, pending: false });
    for (const [previous, run] of [
      [opus, neon],
      [neon, codex],
      [codex, opus],
      [opus, codex],
      [codex, neon],
      [neon, opus],
      [opus, { ...neon, providerThreadId: "a" }],
    ] as const) {
      const note = prompt(previous, run);
      expect(note).toContain("orchestration_plan");
      expect(note).toContain("revision 2");
      expect(note).toContain("paused");
      expect(note).toContain("offsets 220");
      expect(note).not.toContain("private");
    }
    expect(prompt(opus, opus)).toBe("");
    expect(prompt(opus, neon, "Fix this without agents")).toBe("");
    expect(
      coordination(root, "thread", "continue", false, {
        previous: opus,
        run: { ...neon, freshContext: true },
        pending: true,
      }),
    ).toBe("");
    expect(
      coordination(root, "thread", "Check step 231", false, {
        previous: undefined,
        run: neon,
        pending: true,
      }),
    ).toContain("revision 2");
    expect(checkpoint(root, "thread", {})).toMatchObject({ revision: 2, total: 234 });
  }).pipe(Effect.provide(NodeServices.layer)),
);
