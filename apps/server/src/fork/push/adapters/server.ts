// Telling phones, on upstream's thread store, settings and scheduler.
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import { type Card, makeCard } from "@t3tools/fork-core/card";
import { subagentUserWait, turnItemCanChangeUserWait } from "@t3tools/shared/agentAwareness";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as ServerConfig from "../../../config.ts";
import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
import type { AgentAwarenessThread } from "../../../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as AuthSessions from "../../../persistence/AuthSessions.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import type { Note, Phone } from "../contract.ts";
import { PushError, type PushPort } from "../port.ts";
import { makeNamed } from "./names.ts";
import { type AppleKey, cardPayload, isUsable, payload, send, signedToken } from "./apple.ts";
import { nameOf } from "./sessions.ts";
import { speaksThrough, toCardThreads, toMoments } from "./telling.ts";

/** What can start or end a question or a run. Text and tool output cannot. */
const TELLING: ReadonlySet<OrchestrationV2DomainEvent["type"]> = new Set([
  "run.created",
  "run.updated",
  "runtime-request.updated",
  "subagent.updated",
  "thread.settled",
  "thread.snoozed",
  "thread.unsnoozed",
]);

/** A subagent's card for the person is an item of its turn, which is text and tools otherwise. */
export const isTelling = (event: OrchestrationV2DomainEvent): boolean =>
  TELLING.has(event.type) ||
  (event.type === "turn-item.updated" && turnItemCanChangeUserWait(event.payload));

/** What an agent left running in the background can end, or begin to wait for the person, by itself. */
function makeIsWorkNews() {
  const known = new Map<string, string>();
  return (event: OrchestrationV2DomainEvent): boolean => {
    if (event.type !== "provider-thread.updated") return false;
    const { id, pendingBackgroundTasks = [] } = event.payload;
    const tasks = pendingBackgroundTasks
      .map(({ taskId, needsUserAction }) => `${taskId} ${needsUserAction === true}`)
      .join("\n");
    if ((known.get(id) ?? "") === tasks) return false;
    if (tasks === "") known.delete(id);
    else known.set(id, tasks);
    return true;
  };
}

const RECENT = { minutes: 10 };
const TOKEN_LASTS_SECONDS = 40 * 60;
const KEY_FILE = /^AuthKey_([A-Z0-9]{10})\.p8$/;
const TEAM = /^[A-Z0-9]{10}$/;

const inOurWords = Effect.mapError((cause: unknown) => new PushError({ cause }));

/** `push/<team>/AuthKey_<key>.p8` in the app's folder, named as Apple's download is. */
const makeReadKey = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const folder = path.join(baseDir, "push");
  return Effect.gen(function* () {
    if (!(yield* files.exists(folder))) return null;
    for (const teamId of (yield* files.readDirectory(folder)).filter((name) => TEAM.test(name))) {
      for (const name of yield* files.readDirectory(path.join(folder, teamId))) {
        const keyId = KEY_FILE.exec(name)?.[1];
        if (keyId === undefined) continue;
        const pem = yield* files.readFileString(path.join(folder, teamId, name));
        if (isUsable(pem)) return { teamId, keyId, pem } satisfies AppleKey;
        yield* Effect.logWarning("not a key for Apple's push service", { file: name });
      }
    }
    return null;
  });
});

/** Signs a token when the last one gets old or the key is another. */
function makeTokens() {
  let last: { readonly token: string; readonly at: number; readonly keyId: string } | null = null;
  return (key: AppleKey, now: number): string => {
    if (last === null || last.keyId !== key.keyId || now - last.at > TOKEN_LASTS_SECONDS)
      last = { token: signedToken(key, now), at: now, keyId: key.keyId };
    return last.token;
  };
}

/** Counts what matters in the threads; everyone who asks sees each change once, and one while nobody listens. */
export const makeCounter = Effect.fnUntraced(function* <E, R>(
  events: Stream.Stream<OrchestrationV2DomainEvent, E, R>,
) {
  let changes = 0;
  let isDeaf = false;
  const isWorkNews = makeIsWorkNews();
  const count = (event: OrchestrationV2DomainEvent) =>
    Effect.sync(() => {
      // The first one after a break also stands for what was missed.
      const isNews = isWorkNews(event) || isTelling(event);
      if (isDeaf || isNews) changes += 1;
      isDeaf = false;
    });
  yield* Stream.runForEach(events, count).pipe(
    Effect.tapError((cause) => {
      isDeaf = true;
      return Effect.logWarning("the phones' news listens again", { cause });
    }),
    Effect.retry({ schedule: Schedule.spaced("1 minute"), times: 1_000 }),
    Effect.forkScoped,
  );
  return () => {
    let seen = -1;
    return Effect.sync(() => {
      const answer = isDeaf || seen !== changes;
      seen = changes;
      return answer;
    });
  };
});

const makeWithPlan =
  (threads: Pick<ThreadManagement.ThreadManagementService["Service"], "getThreadRecords">) =>
  (thread: AgentAwarenessThread) =>
    thread.hasActionableProposedPlan && thread.activeRunId === null
      ? Effect.map(
          threads.getThreadRecords(thread.id, ["plans"]),
          ({ thread: { interactionMode }, plans }) => ({
            ...thread,
            hasPlanReady:
              interactionMode === "plan" &&
              plans.some(
                ({ kind, status, runId }) =>
                  kind === "proposed_plan" && status === "active" && runId === thread.latestRunId,
              ),
          }),
        )
      : Effect.succeed({ ...thread, hasPlanReady: false });

type Snapshots = Pick<
  ThreadManagement.ThreadManagementService["Service"],
  "getAgentAwarenessSnapshot"
>;

/** A thread that ended long ago is not among the recent ones, but still speaks for its subagents. */
const withSpeakers = Effect.fnUntraced(function* (
  store: Snapshots,
  recent: ReadonlyArray<AgentAwarenessThread>,
) {
  const all = new Map(recent.map((thread) => [thread.id, thread]));
  const seen = new Set<ThreadId>();
  const above = recent.flatMap((thread) =>
    subagentUserWait(thread) === null ? [] : [speaksThrough(thread)],
  );
  for (const id of above) {
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    const thread = all.get(id) ?? (yield* store.getAgentAwarenessSnapshot(id)).threads[0];
    if (thread === undefined) continue;
    all.set(id, thread);
    above.push(speaksThrough(thread));
  }
  return [...all.values()];
});

/**
 * The phones that are still signed in here. When that cannot be read, this fails and the look is
 * made again. One that was removed is taken out of the settings, and so is one from before entries
 * said whose they are: a phone that misses itself there writes itself down again.
 */
const makeSignedInPhones = Effect.fnUntraced(function* (
  settings: ServerSettings.ServerSettingsService["Service"],
) {
  const sessions = yield* AuthSessions.AuthSessionRepository;
  return Effect.gen(function* () {
    const active = yield* sessions.listActive({ now: yield* DateTime.now });
    const signedIn = new Set(active.map(nameOf));
    const { phonesToTell } = yield* settings.getSettings;
    const phones = Object.entries(phonesToTell).flatMap(([id, phone]) =>
      phone === null ? [] : [{ id, ...phone }],
    );
    const isHere = ({ session }: (typeof phones)[number]) =>
      session !== undefined && signedIn.has(session);
    const gone = phones.filter((phone) => !isHere(phone));
    if (gone.length > 0) {
      const out = Object.fromEntries(gone.map(({ id }) => [id, null]));
      yield* settings.updateSettings({ phonesToTell: out });
    }
    return phones.filter(isHere);
  });
});

const makePort = Effect.gen(function* () {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const settings = yield* ServerSettings.ServerSettingsService;
  const environment = yield* ServerEnvironment.ServerEnvironmentIdentity;
  const signedInPhones = yield* makeSignedInPhones(settings);
  const readKey = yield* makeReadKey;
  const tokenFor = makeTokens();
  const named = makeNamed(threads);
  const withPlan = makeWithPlan(threads);
  const makeTakeChange = yield* makeCounter(threads.streamDomainEvents);

  const recentThreads = Effect.gen(function* () {
    const now = yield* DateTime.now;
    const completedAfter = DateTime.formatIso(DateTime.subtract(now, RECENT));
    const snapshot = yield* threads.getAgentAwarenessSnapshot(undefined, { completedAfter });
    const all = yield* withSpeakers(threads, snapshot.threads);
    const list = yield* Effect.forEach(all, (thread) => Effect.flatMap(named(thread), withPlan));
    return { list, now };
  });

  const deliver = Effect.fnUntraced(function* (
    phone: Phone,
    kind: "alert" | "liveactivity",
    toBody: (now: number) => object,
    { isUrgent = true, sameAs = null }: { isUrgent?: boolean; sameAs?: string | null },
  ) {
    const key = yield* readKey;
    if (key === null) return yield* Effect.fail("the Apple key is gone");
    const now = Math.floor(DateTime.toEpochMillis(yield* DateTime.now) / 1000);
    const token = tokenFor(key, now);
    const message = { phone, kind, token, body: toBody(now), isUrgent, sameAs, now };
    return yield* Effect.tryPromise({
      try: () => send(message),
      catch: (cause) => new PushError({ cause }),
    });
  });

  return {
    makeTakeChange,
    phones: Effect.gen(function* () {
      const { canTellPhones } = yield* settings.getSettings;
      const hasKey = (yield* readKey) !== null;
      // The phone shows whether this Mac can reach it.
      if (hasKey !== canTellPhones) yield* settings.updateSettings({ canTellPhones: hasKey });
      return hasKey ? yield* signedInPhones : [];
    }).pipe(inOurWords),
    moments: recentThreads.pipe(
      Effect.map(({ list, now }) => toMoments(list, now)),
      inOurWords,
    ),
    send: Effect.fnUntraced(function* (phone: Phone, note: Note) {
      const id = yield* environment.getEnvironmentId;
      return yield* deliver(phone, "alert", () => payload(note, id), { sameAs: note.id });
    }, inOurWords),
    card: Effect.gen(function* () {
      const { list, now } = yield* recentThreads;
      const rows = toCardThreads(list, yield* environment.getEnvironmentId, now);
      return makeCard("Helmline", rows, DateTime.toEpochMillis(now));
    }).pipe(inOurWords),
    showCard: (phone: Phone, card: Card | null, isNews: boolean) =>
      deliver(
        { ...phone, token: phone.card ?? "" },
        "liveactivity",
        (now) => cardPayload(card, now),
        { isUrgent: isNews },
      ).pipe(inOurWords),
    forget: Effect.fnUntraced(function* ({ id, token }: Phone) {
      const { phonesToTell } = yield* settings.getSettings;
      // It may have come back with another address by now.
      if (phonesToTell[id]?.token !== token) return;
      yield* settings.updateSettings({ phonesToTell: { [id]: null } });
    }, inOurWords),
  } satisfies PushPort;
});

/** Who is signed in, out of the database that upstream keeps. */
export const layerSessions = AuthSessions.layer;

/** @param start makes the look that the scheduler repeats every few seconds */
export const layer = <E>(start: (port: PushPort) => () => Effect.Effect<void, E>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const scheduler = yield* Scheduler.Scheduler;
      const look = start(yield* makePort);
      yield* scheduler.register("phones", look());
    }),
  );
