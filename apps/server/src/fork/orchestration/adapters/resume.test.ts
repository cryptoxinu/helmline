import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Scope from "effect/Scope";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { checkpoint } from "./journal.ts";
import type { Turn } from "./reader.ts";
import { coordination } from "./resume.ts";

const total = 234;
const turn = (session: string, model: string, more: Partial<Turn> = {}): Turn => ({
  id: `run-${session}-${model}`,
  providerThreadId: session,
  modelSelection: { model },
  ...more,
});
const opus = turn("a", "opus");
const neon = turn("b", "neon");
const codex = turn("c", "codex");

const savedPlan = Effect.gen(function* () {
  const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
  const tasks = Array.from({ length: total }, (_, i) => ({
    id: String(i),
    title: "private task",
    ...(i === 230 ? { status: "running" as const, attempts: 1 } : { status: "pending" as const }),
  }));
  const plan = { goal: "private goal", next: "private next", decisions: "", paused: false, tasks };
  checkpoint(root, "thread", { revision: 0, plan });
  checkpoint(root, "thread", { revision: 1, patch: { paused: true } });
  return (run: Turn, text = "Check step 231", runs: readonly Turn[] = [], pending = false) =>
    coordination(root, "thread", text, false, { run, runs, pending });
});
const live = <A, E>(body: Effect.Effect<A, E, FileSystem.FileSystem | Scope.Scope>) =>
  body.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.effect("tells each model once about off-page work, without plan content", () =>
  live(
    Effect.gen(function* () {
      const send = yield* savedPlan;
      const sameSession = turn("a", "neon");
      for (const run of [opus, neon, codex, opus, codex, neon, opus, sameSession]) {
        const note = send(run);
        expect(note).toContain("orchestration_plan");
        expect(note).toContain("revision 2 (paused), 0/234");
        expect(note).toContain("offsets 220");
        expect(note).not.toContain("private");
        expect(send(run)).toBe("");
      }
    }),
  ),
);

it.effect("still owes the note after turns that could not carry it", () =>
  live(
    Effect.gen(function* () {
      const send = yield* savedPlan;
      send(opus);
      // Plan mode and notices never call in, so the first Neon message may be a later run.
      expect(send(neon, "Fix this without agents")).toBe("");
      expect(send(neon)).toContain("offsets 220");
    }),
  ),
);

it.effect("repeats a note whose turn never reached the model or whose session was rebuilt", () =>
  live(
    Effect.gen(function* () {
      const send = yield* savedPlan;
      send(neon);
      expect(send(neon, "Check step 231", [{ ...neon, status: "failed" }])).toContain("revision 2");
      expect(send(neon, "Check step 231", [{ ...neon, status: "completed" }])).toBe("");
      expect(send(neon, "Check step 231", [], true)).toContain("revision 2");
    }),
  ),
);

it.effect("keeps a fresh session free of the plan until the user asks", () =>
  live(
    Effect.gen(function* () {
      const send = yield* savedPlan;
      send(opus);
      expect(send({ ...neon, freshContext: true })).toBe("");
      expect(send(neon)).toBe("");
      expect(send({ ...codex, freshContext: true }, "pause")).toContain("revision 2");
    }),
  ),
);

it.effect("adds nothing when the thread has no plan", () =>
  live(
    Effect.gen(function* () {
      const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
      const send = (run: Turn) =>
        coordination(root, "thread", "continue", false, { run, runs: [], pending: false });
      expect(send(opus)).toBe("");
      expect(send(neon)).toBe("");
    }),
  ),
);
