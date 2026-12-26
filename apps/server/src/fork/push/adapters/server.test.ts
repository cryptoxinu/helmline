// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect's Crypto cannot make a key file.
import * as NodeCrypto from "node:crypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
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
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as ServerConfig from "../../../config.ts";
import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
import type { AgentAwarenessThread } from "../../../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as AuthSessions from "../../../persistence/AuthSessions.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import type { PushPort } from "../port.ts";
import * as Push from "./server.ts";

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
const ID_OF_PHONE = "p1";
const ENTRY = {
  name: "Phone",
  token: "aabb",
  app: "com.example.helmline",
  sandbox: false,
  results: true,
  card: null,
};

const PHONE = { id: ID_OF_PHONE, ...ENTRY };

const later = DateTime.add(NOW, { hours: 1 });

it.each([
  ["work says nothing", [thread()], []],
  ["a command", [thread({ pendingRuntimeRequest: request("command") })], ["permission"]],
  ["a question", [thread({ pendingRuntimeRequest: request("user_input") })], ["question"]],
  ["a result", [thread({ status: "completed" })], ["finished"]],
  ["a plan", [thread({ status: "completed", hasPlanReady: true })], ["plan"]],
  ["a new version at work", [thread({ hasPlanReady: true })], []],
  ["an error", [thread({ status: "failed" })], ["failed"]],
  ["stopped by a person", [thread({ status: "interrupted" })], []],
  ["put off", [thread({ status: "failed", snoozedUntil: later })], []],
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

it("a subagent of a thread that was put off stays quiet", () => {
  assert.lengthOf(Push.toMoments([thread({ snoozedUntil: later }), child], NOW), 0);
});

it("the card says who waits, who works, and what ended", () => {
  const rows = (...threads: ReadonlyArray<AgentAwarenessThread>) =>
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

it.effect("two phones that change at the same time both stay", () =>
  Effect.gen(function* () {
    const settings = yield* ServerSettings.ServerSettingsService;
    const change = (id: string, card: string) =>
      settings.updateSettings({ phonesToTell: { [id]: { ...ENTRY, card } } });
    yield* Effect.all([change("one", "c1"), change("two", "c2")], { concurrency: 2 });
    const { phonesToTell } = yield* settings.updateSettings({ phonesToTell: { one: ENTRY } });
    assert.deepStrictEqual(phonesToTell, { one: ENTRY, two: { ...ENTRY, card: "c2" } });
  }).pipe(Effect.provide(ServerSettings.layerTest())),
);

it("work that goes on does not change the card", () => {
  const at = (updatedAt: DateTime.Utc) =>
    Push.toCardThreads([thread({ updatedAt })], EnvironmentId.make("mac"), NOW);
  assert.deepStrictEqual(at(NOW), at(later));
});

type SignedIn = Effect.Effect<ReadonlyArray<{ client: { deviceType: string } }>, string>;
const signedIn = (...types: ReadonlyArray<string>): SignedIn =>
  Effect.succeed(types.map((deviceType) => ({ client: { deviceType } })));

/** The port on a made-up Mac with one phone and no key yet. */
const withPort = <A, E, R>(
  use: (port: PushPort) => Effect.Effect<A, E, R>,
  sessions: { now: SignedIn } = { now: signedIn("mobile") },
) => {
  const ports: Array<PushPort> = [];
  const layer = Push.layer((port) => {
    ports.push(port);
    return () => Effect.void;
  }).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        ServerSettings.layerTest({ phonesToTell: { [ID_OF_PHONE]: ENTRY } }),
        ServerConfig.layerTest(process.cwd(), { prefix: "push-" }),
        Layer.succeed(ThreadManagement.ThreadManagementService, {
          streamDomainEvents: Stream.empty,
          getAgentAwarenessSnapshot: () => Effect.succeed({ threads: [thread()] }),
          getThreadRecords: () =>
            Effect.succeed({ thread: {}, messages: [{ text: "Fix the login" }] }),
        } as never),
        Layer.succeed(ServerEnvironment.ServerEnvironmentIdentity, {
          getEnvironmentId: Effect.succeed(EnvironmentId.make("mac")),
        }),
        Layer.succeed(Scheduler.Scheduler, { register: () => Effect.void }),
        Layer.succeed(AuthSessions.AuthSessionRepository, {
          listActive: () => Effect.suspend(() => sessions.now),
        } as never),
      ),
    ),
    Layer.provideMerge(NodeServices.layer),
  );
  return Effect.suspend(() => use(ports[0]!)).pipe(Effect.provide(layer));
};

const putKey = Effect.fnUntraced(function* (text: string) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const folder = path.join(baseDir, "push", "TEAM000000");
  yield* files.makeDirectory(folder, { recursive: true });
  yield* files.writeFileString(path.join(folder, "AuthKey_KEY0000000.p8"), text);
});
const goodKey = () =>
  NodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({
    type: "pkcs8",
    format: "pem",
  }) as string;

it.live("a phone that was removed hears nothing until it is paired again", () => {
  const sessions = { now: signedIn("desktop", "mobile") };
  const told = (port: PushPort) => Effect.map(port.phones, ({ length }) => length);
  return withPort(
    (port) =>
      Effect.gen(function* () {
        yield* putKey(goodKey());
        assert.strictEqual(yield* told(port), 1);
        sessions.now = signedIn("desktop");
        assert.strictEqual(yield* told(port), 0);
        sessions.now = Effect.fail("busy");
        assert.strictEqual(yield* told(port), 1);
        sessions.now = signedIn("unknown");
        assert.strictEqual(yield* told(port), 1);
      }),
    sessions,
  );
});

it.effect("a listener that broke is no reason to miss something", () =>
  Effect.gen(function* () {
    const events = yield* Queue.unbounded<never>();
    let isBroken = true;
    const stream = Stream.suspend(() =>
      isBroken ? Stream.fail("closed") : Stream.fromQueue(events),
    );
    const takeChange = (yield* Push.makeCounter(stream))();
    yield* TestClock.adjust("1 second");
    assert.isTrue(yield* takeChange);
    assert.isTrue(yield* takeChange);
    isBroken = false;
    yield* TestClock.adjust("1 minute");
    yield* Queue.offer(events, { type: "message.updated" } as never);
    yield* TestClock.adjust("1 second");
    assert.isTrue(yield* takeChange);
    assert.isFalse(yield* takeChange);
  }).pipe(Effect.scoped),
);

it.live("phones can be told once the Apple key is in its folder", () =>
  withPort((port) =>
    Effect.gen(function* () {
      const settings = yield* ServerSettings.ServerSettingsService;
      assert.lengthOf(yield* port.phones, 0);
      yield* putKey("no key");
      assert.lengthOf(yield* port.phones, 0);
      yield* putKey(goodKey());
      assert.deepStrictEqual(yield* port.phones, [PHONE]);
      assert.isTrue((yield* settings.getSettings).canTellPhones);
      // It came back with another address while Apple said that the old one is gone.
      yield* port.forget({ ...PHONE, token: "older" });
      assert.lengthOf(yield* port.phones, 1);
      yield* port.forget(PHONE);
      assert.lengthOf(yield* port.phones, 0);
    }),
  ),
);

it.effect("neither the card nor a message calls a thread after what the person wrote", () =>
  withPort((port) =>
    Effect.gen(function* () {
      const card = yield* port.card;
      assert.deepStrictEqual(
        card.activities.map(({ threadTitle }) => threadTitle),
        ["New thread"],
      );
    }),
  ),
);

it("a card that a subagent shows the person is news, its text and tools are not", () => {
  const item = (type: string) =>
    ({ type: "turn-item.updated", payload: { type } }) as unknown as Parameters<
      typeof Push.isTelling
    >[0];
  assert.isTrue(Push.isTelling(item("link_request")));
  assert.isTrue(Push.isTelling(item("secret_request")));
  assert.isFalse(Push.isTelling(item("assistant_message")));
});
