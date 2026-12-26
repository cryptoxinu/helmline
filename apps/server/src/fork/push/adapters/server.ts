// Telling phones, on upstream's thread store, settings and scheduler.
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import { type Card, type CardPhase, type CardThread, makeCard } from "@t3tools/fork-core/card";
import {
  projectThreadAwarenessV2,
  subagentUserWait,
  turnItemCanChangeUserWait,
} from "@t3tools/shared/agentAwareness";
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
import type { Kind, Note, Phone, ThreadMoment } from "../contract.ts";
import { PushError, type PushPort } from "../port.ts";
import { makeNamed } from "./names.ts";
import { type AppleKey, cardPayload, isUsable, payload, send, signedToken } from "./apple.ts";

/** What can start or end a question or a run. Text and tool output cannot. */
const TELLING: ReadonlySet<OrchestrationV2DomainEvent["type"]> = new Set([
  "run.created",
  "run.updated",
  "runtime-request.updated",
  "subagent.updated",
  "thread.settled",
]);

/** A subagent's card for the person is an item of its turn, which is text and tools otherwise. */
export const isTelling = (event: OrchestrationV2DomainEvent): boolean =>
  TELLING.has(event.type) ||
  (event.type === "turn-item.updated" && turnItemCanChangeUserWait(event.payload));

const NO_PHONE: ReadonlySet<string> = new Set(["desktop", "bot"]);
const RECENT = { minutes: 10 };
const TOKEN_LASTS_SECONDS = 40 * 60;
const KEY_FILE = /^AuthKey_([A-Z0-9]{10})\.p8$/;
const TEAM = /^[A-Z0-9]{10}$/;

const KINDS: Readonly<Record<string, Kind>> = {
  waiting_for_approval: "permission",
  waiting_for_input: "question",
  completed: "finished",
  failed: "failed",
};

const inOurWords = Effect.mapError((cause: unknown) => new PushError({ cause }));

const isQuiet = ({ archivedAt, snoozedUntil }: AgentAwarenessThread, now: DateTime.Utc) =>
  archivedAt !== null || (snoozedUntil != null && DateTime.isGreaterThan(snoozedUntil, now));

/** A thread as the store tells it, and whether its last turn left a plan for the person. */
export type Telling = AgentAwarenessThread & { readonly hasPlanReady: boolean };

/** What a thread has to say, or nothing. A subagent speaks through the thread that started it. */
export function toMoments(
  threads: ReadonlyArray<Telling>,
  now: DateTime.Utc,
): ReadonlyArray<ThreadMoment> {
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  return threads.flatMap((thread): ReadonlyArray<ThreadMoment> => {
    if (isQuiet(thread, now)) return [];
    const wait = subagentUserWait(thread);
    if (wait !== null) {
      const speaker = byId.get(thread.lineage.parentThreadId ?? thread.id) ?? thread;
      if (isQuiet(speaker, now)) return [];
      const kind = wait.waitsForInput ? "question" : "permission";
      const { id: threadId } = speaker;
      return [{ id: `${thread.id} ${wait.id}`, kind, threadId, title: speaker.title }];
    }
    const state = projectThreadAwarenessV2({
      environmentId: "" as never,
      project: { title: "" },
      thread,
    });
    const said = KINDS[state?.phase ?? ""];
    if (said === undefined) return [];
    const kind = said === "finished" && thread.hasPlanReady ? "plan" : said;
    const about = thread.pendingRuntimeRequest?.id ?? thread.latestRunId ?? "";
    return [
      // One name for both, so that a plan that is built or replaced later does not ring again as finished.
      { id: `${thread.id} ${said} ${about}`, kind, threadId: thread.id, title: thread.title },
    ];
  });
}

const PHASES: Readonly<Record<string, CardPhase>> = {
  starting: "running",
  running: "running",
  waiting_for_approval: "waiting_for_approval",
  waiting_for_input: "waiting_for_input",
  completed: "completed",
  failed: "failed",
};

/** This Mac's threads as rows of the card. Apple passes them on, so the project stays out. */
export function toCardThreads(
  threads: ReadonlyArray<AgentAwarenessThread>,
  environmentId: EnvironmentId,
  now: DateTime.Utc,
): ReadonlyArray<CardThread> {
  return threads.flatMap((thread): ReadonlyArray<CardThread> => {
    if (isQuiet(thread, now)) return [];
    const waiting = threads
      .filter(({ lineage }) => lineage.parentThreadId === thread.id)
      .flatMap((child) => {
        const wait = isQuiet(child, now) ? null : subagentUserWait(child);
        return wait === null ? [] : [{ ...wait, updatedAt: child.updatedAt }];
      })[0];
    const state = projectThreadAwarenessV2({
      environmentId,
      project: { title: "" },
      thread,
      pendingSubagentRequest:
        waiting === undefined
          ? null
          : {
              requestId: waiting.id,
              updatedAt: waiting.updatedAt,
              waitsForInput: waiting.waitsForInput,
            },
    });
    const phase = PHASES[state?.phase ?? ""];
    if (state === null || phase === undefined) return [];
    const { id: threadId } = thread;
    // A thread at work changes all the time; its row says only that it works.
    const at = phase === "running" ? 0 : Date.parse(state.updatedAt);
    return [{ environmentId, threadId, title: thread.title, project: null, phase, at }];
  });
}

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
  const count = (event: OrchestrationV2DomainEvent) =>
    Effect.sync(() => {
      // The first one after a break also stands for what was missed.
      if (isDeaf || isTelling(event)) changes += 1;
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

/** The server leaves a plan open that was built in part, so the thread must still be planning. */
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

/** Signed in here, and not as a computer. A phone that you remove is signed out. */
const makeHasPhone = Effect.map(AuthSessions.AuthSessionRepository, (sessions) =>
  Effect.gen(function* () {
    const active = yield* sessions.listActive({ now: yield* DateTime.now });
    return active.some(({ client: { deviceType } }) => !NO_PHONE.has(deviceType));
  }).pipe(
    // A message too many is better than a question that nobody hears of.
    Effect.catch((cause) =>
      Effect.logWarning("the signed-in phones could not be read", { cause }).pipe(Effect.as(true)),
    ),
  ),
);

const makePort = Effect.gen(function* () {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const settings = yield* ServerSettings.ServerSettingsService;
  const environment = yield* ServerEnvironment.ServerEnvironmentIdentity;
  const hasPhone = yield* makeHasPhone;
  const readKey = yield* makeReadKey;
  const tokenFor = makeTokens();
  const named = makeNamed(threads);
  const withPlan = makeWithPlan(threads);
  const makeTakeChange = yield* makeCounter(threads.streamDomainEvents);

  const recentThreads = Effect.gen(function* () {
    const now = yield* DateTime.now;
    const completedAfter = DateTime.formatIso(DateTime.subtract(now, RECENT));
    const snapshot = yield* threads.getAgentAwarenessSnapshot(undefined, { completedAfter });
    return { list: yield* Effect.forEach(snapshot.threads, named), now };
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
      const { phonesToTell, canTellPhones } = yield* settings.getSettings;
      const hasKey = (yield* readKey) !== null;
      // The phone shows whether this Mac can reach it.
      if (hasKey !== canTellPhones) yield* settings.updateSettings({ canTellPhones: hasKey });
      if (!hasKey || !(yield* hasPhone)) return [];
      return Object.entries(phonesToTell).flatMap(([id, phone]) =>
        phone === null ? [] : [{ id, ...phone }],
      );
    }).pipe(inOurWords),
    moments: recentThreads.pipe(
      Effect.flatMap(({ list, now }) =>
        Effect.map(Effect.forEach(list, withPlan), (telling) => toMoments(telling, now)),
      ),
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
