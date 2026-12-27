import { expect, it } from "vite-plus/test";

import { schedule, type Task, type ScheduleInput } from "./schedule.ts";

const pending = (id: string, fields: Partial<Task> = {}): Task => ({
  id,
  status: "pending",
  paths: [],
  ...fields,
});

const plan = (tasks: Task[], options: Partial<ScheduleInput> = {}) =>
  schedule({ tasks, concurrency: 4, models: [{ id: "one", remaining: 80 }], ...options });

it("keeps missing and cyclic dependencies waiting until their prerequisites have evidence", () => {
  const tasks = [
    pending("one", { status: "completed", evidence: "   " }),
    pending("two", { dependsOn: ["one"] }),
    pending("three", { dependsOn: ["missing"] }),
    pending("four", { dependsOn: ["five"] }),
    pending("five", { dependsOn: ["four"] }),
  ];
  expect(plan(tasks)).toMatchObject({ assignments: [], verified: [] });
  expect(
    plan([pending("one", { status: "completed", evidence: "tests passed" }), ...tasks.slice(1)]),
  ).toMatchObject({ assignments: [{ id: "two" }], verified: ["one"] });
});

it("withholds duplicate tasks including competing claims to completed work", () => {
  const duplicate = pending("a", { status: "completed", evidence: "passed" });
  const result = plan([duplicate, pending("a"), pending("b", { dependsOn: ["a"] })]);
  expect(result).toMatchObject({ assignments: [], verified: [] });
  expect(result.blocked).toContainEqual({ id: "a", reason: "duplicate" });
});

it("locks directories across the current batch and existing workers", () => {
  const result = plan([
    pending("live", { status: "running", paths: ["./App/UI/"] }),
    pending("parent", { paths: ["app"] }),
    pending("nested", { paths: ["app//ui/view.ts"] }),
    pending("other", { paths: ["App/UIPreview"] }),
    pending("alias", { paths: ["app\\UIPreview\\file"] }),
    { id: "unknown", status: "pending" },
    pending("read"),
  ]);
  expect(result.assignments.map((a) => a.id)).toEqual(["other", "read"]);
});

it("reserves an unknown write scope and still admits readers", () => {
  const result = plan([
    { id: "first", status: "pending" },
    pending("writer", { paths: ["lib"] }),
    pending("reader"),
  ]);
  expect(result.assignments.map((a) => a.id)).toEqual(["first", "reader"]);
});

it("chooses free models by quota then context and honors explicit model limits", () => {
  const result = plan(
    [
      pending("live", { status: "running", model: "busy" }),
      pending("pinned", { model: "empty" }),
      pending("free"),
      pending("fallback"),
      pending("last"),
    ],
    {
      models: [
        { id: "unknown", remaining: null },
        { id: "busy", remaining: 100, slots: 1 },
        { id: "empty", remaining: 0 },
        { id: "small", remaining: 50, contextWindow: 8000, slots: 1 },
        { id: "large", remaining: 50, contextWindow: 32000, slots: 1 },
      ],
    },
  );
  expect(result.assignments).toEqual([
    { id: "free", model: "large" },
    { id: "fallback", model: "small" },
    { id: "last", model: "unknown" },
  ]);
});

it("limits new starts by spare resources, concurrency and priority", () => {
  const tasks = [
    pending("first"),
    pending("urgent", { priority: 10 }),
    pending("worker", { status: "running" }),
  ];
  const expected = [{ id: "urgent", model: "one" }];
  expect(plan(tasks, { concurrency: 2 }).assignments).toEqual(expected);
  expect(plan(tasks, { availableSlots: 1 }).assignments).toEqual(expected);
  expect(plan(tasks, { availableSlots: 0 }).assignments).toEqual([]);
  expect(plan(tasks, { concurrency: Number.NaN }).assignments).toEqual([]);
});

it("never assumes an unlimited retry budget from an incomplete snapshot", () => {
  const tasks = [
    pending("missing", { status: "failed" }),
    pending("stop", { status: "failed", attempts: 2 }),
    pending("retry", { status: "failed", attempts: 1 }),
  ];
  expect(plan(tasks).assignments).toEqual([{ id: "retry", model: "one" }]);
  expect(plan(tasks, { maxRetries: 0 }).assignments).toEqual([]);
});

it("keeps a stale completion from releasing work behind a missing prerequisite", () => {
  const tasks = [
    pending("stale", { status: "completed", evidence: "tested", dependsOn: ["removed"] }),
    pending("next", { dependsOn: ["stale"] }),
  ];
  expect(plan(tasks)).toMatchObject({ assignments: [], verified: [] });
});

it("does not reset the retry limit when an interrupted worker returns to the queue", () => {
  expect(plan([pending("again", { attempts: 2 })]).assignments).toEqual([]);
});
it("accounts for unlabelled workers before offering a single-slot model", () => {
  expect(
    schedule({
      tasks: [pending("one", { status: "running" }), pending("next")],
      concurrency: 3,
      models: [{ id: "small", slots: 1, remaining: 100 }],
    }).assignments,
  ).toEqual([]);
});
