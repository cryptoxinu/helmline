import { assert, it } from "@effect/vitest";
import {
  EnvironmentId,
  ProjectId,
  RunId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as EffectOutbox from "../../../orchestration-v2/EffectOutbox.ts";
import * as Push from "./telling.ts";

const NOW = DateTime.makeUnsafe("2026-01-01T12:00:00.000Z");
const ID = ThreadId.make("thread:1");

const thread = (more: Partial<Push.Telling> = {}): Push.Telling => ({
  id: ID,
  projectId: ProjectId.make("project:1"),
  title: "Fix the login",
  lineage: { rootThreadId: ID, parentThreadId: null, relationshipToParent: null },
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test" },
  creationSource: "web",
  status: "running",
  settledOverride: null,
  pendingRuntimeRequest: null,
  hasActionableProposedPlan: false,
  hasPlanReady: false,
  activeRunId: null,
  latestRunId: RunId.make("run:1"),
  latestRunCompletedAt: null,
  archivedAt: null,
  updatedAt: NOW,
  lastErrorClass: null,
  ...more,
});
const request = (kind: "command" | "user_input") => ({
  id: RuntimeRequestId.make("request:1"),
  kind,
  createdAt: NOW,
});
const CHILD = ThreadId.make("thread:child");
const child = thread({
  id: CHILD,
  title: "Read the logs",
  lineage: { rootThreadId: ID, parentThreadId: ID, relationshipToParent: "subagent" },
  activityRunStatus: "running",
  pendingRuntimeRequest: request("command"),
});
const later = DateTime.add(NOW, { hours: 1 });

it.each([
  ["work says nothing", [thread()], []],
  ["a command", [thread({ pendingRuntimeRequest: request("command") })], ["permission"]],
  ["a question", [thread({ pendingRuntimeRequest: request("user_input") })], ["question"]],
  ["a result", [thread({ status: "completed" })], ["finished"]],
  ["a plan", [thread({ status: "completed", hasPlanReady: true })], ["plan"]],
  ["a new version at work", [thread({ hasPlanReady: true })], []],
  ["an error", [thread({ status: "failed" })], ["failed"]],
  [
    "an account that ran out",
    [thread({ status: "failed", lastErrorClass: "usage_limit" })],
    ["limited"],
  ],
  ["stopped by a person", [thread({ status: "interrupted" })], []],
  ["put off", [thread({ status: "completed", snoozedUntil: later })], []],
  ["archived", [thread({ status: "failed", archivedAt: NOW })], []],
] as const)("%s", (_, threads, kinds) => {
  assert.deepStrictEqual(
    Push.toMoments(threads, NOW).map(({ kind }) => kind),
    [...kinds],
  );
});

it("a subagent speaks through the thread that started it", () => {
  const [moment, ...others] = Push.toMoments([thread(), child], NOW);
  assert.lengthOf(others, 0);
  assert.strictEqual(moment?.threadId, ID);
  assert.strictEqual(moment?.title, "Fix the login");
  assert.strictEqual(moment?.kind, "permission");
});

const kindsOf = (...threads: ReadonlyArray<Push.Telling>) =>
  Push.toMoments(threads, NOW).map(({ kind, threadId }) => `${threadId} ${kind}`);
const phasesOf = (...threads: ReadonlyArray<Push.Telling>) =>
  Push.toCardThreads(threads, EnvironmentId.make("mac"), NOW).map(
    ({ threadId, phase }) => `${threadId} ${phase}`,
  );

it("a subagent of a subagent speaks through the thread that the person sees", () => {
  const middle = { ...child, pendingRuntimeRequest: null };
  const deep = thread({
    ...child,
    id: ThreadId.make("thread:deep"),
    lineage: { rootThreadId: ID, parentThreadId: CHILD, relationshipToParent: "subagent" },
  });
  assert.deepStrictEqual(kindsOf(thread(), middle, deep), [`${ID} permission`]);
  assert.deepStrictEqual(phasesOf(thread(), middle, deep), [`${ID} waiting_for_approval`]);
});

it("a thread is not finished while its subagent still asks", () => {
  assert.deepStrictEqual(kindsOf(thread({ status: "completed" }), child), [`${ID} permission`]);
});

it("a thread that was put off comes back for what is new, as on Home", () => {
  const before = DateTime.subtract(NOW, { hours: 1 });
  const putOff = (snoozedAt: DateTime.Utc, more: Partial<Push.Telling>) =>
    thread({ snoozedUntil: later, snoozedAt, ...more });
  const question = { pendingRuntimeRequest: request("user_input") };
  assert.deepStrictEqual(kindsOf(putOff(before, question)), [`${ID} question`]);
  assert.deepStrictEqual(kindsOf(putOff(NOW, question)), []);
  assert.deepStrictEqual(kindsOf(putOff(before, {}), child), [`${ID} permission`]);
  const failed = { status: "failed", latestRunCompletedAt: NOW } as const;
  assert.deepStrictEqual(kindsOf(putOff(before, failed)), [`${ID} failed`]);
  assert.deepStrictEqual(phasesOf(putOff(before, failed)), [`${ID} failed`]);
  assert.deepStrictEqual(kindsOf(putOff(before, { ...failed, status: "completed" })), []);
  // The card would call it "Failed", which it is not.
  assert.deepStrictEqual(phasesOf(thread({ ...failed, lastErrorClass: "usage_limit" })), []);
});

it("a card with a question stays the same while subagents go on", () => {
  const at = (updatedAt: DateTime.Utc) =>
    Push.toCardThreads(
      [thread({ updatedAt, pendingRuntimeRequest: request("command") })],
      EnvironmentId.make("mac"),
      NOW,
    );
  assert.deepStrictEqual(at(NOW), at(later));
});

it("a plan that waits for the person does not say Done on the card", () => {
  assert.deepStrictEqual(phasesOf(thread({ status: "completed", hasPlanReady: true })), [
    `${ID} waiting_for_approval`,
  ]);
});

it("the card says who waits, who works, and what ended", () => {
  const rows = (...threads: ReadonlyArray<Push.Telling>) =>
    Push.toCardThreads(threads, EnvironmentId.make("mac"), NOW).map(
      ({ threadId, phase }) => `${threadId} ${phase}`,
    );
  assert.deepStrictEqual(rows(thread()), [`${ID} running`]);
  assert.deepStrictEqual(rows(thread({ status: "completed" })), [`${ID} completed`]);
  assert.deepStrictEqual(rows(thread({ status: "interrupted" })), []);
  assert.deepStrictEqual(rows(thread({ snoozedUntil: later })), []);
  // Its subagent has no row of its own, yet its question shows.
  assert.deepStrictEqual(rows(thread(), child), [`${ID} waiting_for_approval`]);
});

it("work that goes on does not change the card", () => {
  const at = (updatedAt: DateTime.Utc) =>
    Push.toCardThreads([thread({ updatedAt })], EnvironmentId.make("mac"), NOW);
  assert.deepStrictEqual(at(NOW), at(later));
});

it.effect.each([
  ["a failure with a try to come", Effect.succeed(true), []],
  ["the last failure", Effect.succeed(false), ["failed"]],
  [
    "a failure whose tries cannot be read",
    Effect.fail(new EffectOutbox.EffectOutboxError({ operation: "test", cause: "locked" })),
    ["failed"],
  ],
] as const)("%s", ([, isRetried, kinds]) =>
  Effect.gen(function* () {
    const withoutRetried = yield* Push.makeWithoutRetried;
    const moments = Push.toMoments([thread({ status: "failed" })], NOW);
    const told = yield* withoutRetried(moments);
    assert.deepStrictEqual(
      told.map(({ kind }) => kind),
      [...kinds],
    );
    // What a person has to answer is told either way.
    const asks = Push.toMoments([thread({ pendingRuntimeRequest: request("command") })], NOW);
    assert.lengthOf(yield* withoutRetried(asks), 1);
  }).pipe(
    Effect.provideService(EffectOutbox.EffectOutboxV2, {
      hasPendingRestartContinuation: () => isRetried,
    } as unknown as EffectOutbox.EffectOutboxV2["Service"]),
  ),
);
