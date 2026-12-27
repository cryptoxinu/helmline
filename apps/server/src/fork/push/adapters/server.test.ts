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
import * as Exit from "effect/Exit";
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
import { phonesFrom } from "./sessions.ts";

const NOW = DateTime.makeUnsafe("2026-01-01T12:00:00.000Z");
const ID = ThreadId.make("thread:1");

const thread = (more: Partial<AgentAwarenessThread> = {}): AgentAwarenessThread => ({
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
  activeRunId: null,
  latestRunId: RunId.make("run:1"),
  latestRunCompletedAt: null,
  archivedAt: null,
  updatedAt: NOW,
  ...more,
});
const ID_OF_PHONE = "p1";
const ENTRY = {
  name: "Phone",
  token: "aabb",
  app: "com.example.helmline",
  sandbox: false,
  results: true,
  card: null,
  session: "s1",
};

const PHONE = { id: ID_OF_PHONE, ...ENTRY };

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

/** The sessions that count now, by their id; a phone with a key of its own has that beside it. */
const session = (sessionId: string, proofKeyThumbprint: string | null = null) => ({
  sessionId,
  proofKeyThumbprint,
  client: { deviceType: "mobile" },
});
type SignedIn = Effect.Effect<ReadonlyArray<ReturnType<typeof session>>, string>;
const signedIn = (...ids: ReadonlyArray<string>): SignedIn =>
  Effect.succeed(ids.map((id) => session(id)));

/** The port on a made-up Mac with one phone and no key yet. */
const withPort = <A, E, R>(
  use: (port: PushPort) => Effect.Effect<A, E, R>,
  sessions: { now: SignedIn } = { now: signedIn("s1") },
  snapshot: (id?: ThreadId) => ReadonlyArray<AgentAwarenessThread> = () => [thread()],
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
          getAgentAwarenessSnapshot: (id?: ThreadId) => Effect.succeed({ threads: snapshot(id) }),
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

it.live("a phone that was removed hears nothing more, and the other phones go on", () => {
  const sessions = { now: signedIn("mac", "s1", "s2") };
  return withPort(
    (port) =>
      Effect.gen(function* () {
        const settings = yield* ServerSettings.ServerSettingsService;
        const register = (id: string, patch: object, by: ReturnType<typeof session>) =>
          settings.updateSettings(
            phonesFrom({ phonesToTell: { [id]: { ...ENTRY, ...patch } } }, by as never),
          );
        const told = Effect.map(port.phones, (phones) => phones.map(({ id }) => id));
        yield* putKey(goodKey());
        yield* register("p2", { token: "ccdd", session: "s1" }, session("s2"));
        assert.deepStrictEqual(yield* told, ["p1", "p2"]);

        sessions.now = Effect.fail("busy");
        assert.isTrue(Exit.isFailure(yield* Effect.exit(told)));
        sessions.now = signedIn("mac", "s2");
        assert.deepStrictEqual(yield* told, ["p2"]);
        // It is out of the settings, so that the phone writes itself there when it is paired again.
        assert.isNull((yield* settings.getSettings).phonesToTell[ID_OF_PHONE]);

        // A key of its own outlives the session.
        yield* register(ID_OF_PHONE, {}, session("s3", "key"));
        sessions.now = Effect.succeed([session("s4", "key")]);
        assert.deepStrictEqual(yield* told, ["p1"]);
      }),
    sessions,
  );
});

it.live("a phone from before the change is asked to write itself down again", () =>
  withPort((port) =>
    Effect.gen(function* () {
      const settings = yield* ServerSettings.ServerSettingsService;
      const { session: _, ...before } = ENTRY;
      yield* putKey(goodKey());
      yield* settings.updateSettings({ phonesToTell: { old: before } });
      assert.deepStrictEqual(yield* port.phones, [PHONE]);
      assert.isNull((yield* settings.getSettings).phonesToTell["old"]);
    }),
  ),
);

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

it.effect("a subagent's question reaches the phone though its thread ended long ago", () => {
  const child = thread({
    id: ThreadId.make("thread:child"),
    lineage: { rootThreadId: ID, parentThreadId: ID, relationshipToParent: "subagent" },
    activityRunStatus: "running",
    pendingRuntimeRequest: {
      id: RuntimeRequestId.make("request:1"),
      kind: "command",
      createdAt: NOW,
    },
  });
  return withPort(
    (port) =>
      Effect.gen(function* () {
        const moments = yield* port.moments;
        assert.deepStrictEqual(
          moments.map((moment) => [moment.kind, "threadId" in moment && moment.threadId]),
          [["permission", ID]],
        );
        assert.strictEqual((yield* port.card).activeCount, 1);
      }),
    undefined,
    (id) => (id === undefined ? [child] : [thread({ status: "completed" })]),
  );
});

it.effect("background work that ends or begins to wait is news, its other steps are not", () =>
  Effect.gen(function* () {
    const events = yield* Queue.unbounded<never>();
    const takeChange = (yield* Push.makeCounter(Stream.fromQueue(events)))();
    yield* takeChange;
    const isNews = Effect.fnUntraced(function* (...tasks: ReadonlyArray<object>) {
      const payload = { id: "provider-thread:1", pendingBackgroundTasks: tasks };
      yield* Queue.offer(events, { type: "provider-thread.updated", payload } as never);
      yield* TestClock.adjust("1 second");
      return yield* takeChange;
    });
    assert.isFalse(yield* isNews());
    assert.isTrue(yield* isNews({ taskId: "t" }));
    assert.isFalse(yield* isNews({ taskId: "t" }));
    assert.isTrue(yield* isNews({ taskId: "t", needsUserAction: true }));
    assert.isTrue(yield* isNews());
  }).pipe(Effect.scoped),
);
