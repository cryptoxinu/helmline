// Telling phones, on upstream's thread store, settings and scheduler.
import {
  type OrchestrationV2DomainEvent,
  type ServerSettings as Settings,
} from "@t3tools/contracts";
import { projectThreadAwarenessV2, subagentUserWait } from "@t3tools/shared/agentAwareness";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as ServerConfig from "../../../config.ts";
import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
import type { AgentAwarenessThread } from "../../../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import type { Kind, Moment, Note, Phone } from "../contract.ts";
import { PushError, type PushPort } from "../port.ts";
import { type AppleKey, isUsable, payload, send, signedToken } from "./apple.ts";

/** What can start or end a question or a run. Text and tool output cannot. */
const TELLING: ReadonlySet<OrchestrationV2DomainEvent["type"]> = new Set([
  "run.created",
  "run.updated",
  "runtime-request.updated",
  "subagent.updated",
  "thread.settled",
]);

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

/** What a thread has to say, or nothing. A subagent speaks through the thread that started it. */
export function toMoments(
  threads: ReadonlyArray<AgentAwarenessThread>,
  now: DateTime.Utc,
): ReadonlyArray<Moment> {
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const isQuiet = ({ archivedAt, snoozedUntil }: AgentAwarenessThread) =>
    archivedAt !== null || (snoozedUntil != null && DateTime.isGreaterThan(snoozedUntil, now));
  return threads.flatMap((thread): ReadonlyArray<Moment> => {
    if (isQuiet(thread)) return [];
    const wait = subagentUserWait(thread);
    if (wait !== null) {
      const speaker = byId.get(thread.lineage.parentThreadId ?? thread.id) ?? thread;
      if (isQuiet(speaker)) return [];
      const { id, title } = speaker;
      const kind = wait.waitsForInput ? "question" : "permission";
      return [{ id: `${thread.id} ${wait.id}`, kind, threadId: id, title }];
    }
    const state = projectThreadAwarenessV2({
      environmentId: "" as never,
      project: { title: "" },
      thread,
    });
    const kind = KINDS[state?.phase ?? ""];
    if (kind === undefined) return [];
    const about = thread.pendingRuntimeRequest?.id ?? thread.latestRunId ?? "";
    return [
      { id: `${thread.id} ${kind} ${about}`, kind, threadId: thread.id, title: thread.title },
    ];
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

const makePort = Effect.gen(function* () {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const settings = yield* ServerSettings.ServerSettingsService;
  const environment = yield* ServerEnvironment.ServerEnvironmentIdentity;
  const readKey = yield* makeReadKey;
  const tokenFor = makeTokens();
  let hasChanged = true;

  yield* Stream.runForEach(threads.streamDomainEvents, ({ type }) =>
    Effect.sync(() => {
      if (TELLING.has(type)) hasChanged = true;
    }),
  ).pipe(Effect.forkScoped);

  const update = (change: (phones: Settings["phones"]) => Settings["phones"]) =>
    settings.getSettings.pipe(
      Effect.flatMap(({ phones }) => settings.updateSettings({ phones: change(phones) })),
      Effect.asVoid,
      inOurWords,
    );

  return {
    takeChange: Effect.sync(() => {
      const answer = hasChanged;
      hasChanged = false;
      return answer;
    }),
    phones: Effect.gen(function* () {
      const { phones, canTellPhones } = yield* settings.getSettings;
      const hasKey = (yield* readKey) !== null;
      // The phone shows whether this Mac can reach it.
      if (hasKey !== canTellPhones) yield* settings.updateSettings({ canTellPhones: hasKey });
      return hasKey ? phones : [];
    }).pipe(inOurWords),
    moments: Effect.gen(function* () {
      const now = yield* DateTime.now;
      const completedAfter = DateTime.formatIso(DateTime.subtract(now, RECENT));
      const snapshot = yield* threads.getAgentAwarenessSnapshot(undefined, { completedAfter });
      return toMoments(snapshot.threads, now);
    }).pipe(inOurWords),
    send: Effect.fnUntraced(function* (phone: Phone, note: Note) {
      const key = yield* readKey;
      if (key === null) return yield* Effect.fail("the Apple key is gone");
      const now = Math.floor(DateTime.toEpochMillis(yield* DateTime.now) / 1000);
      const body = payload(note, yield* environment.getEnvironmentId);
      const token = tokenFor(key, now);
      return yield* Effect.tryPromise({
        try: () => send({ phone, token, body, now }),
        catch: (cause) => new PushError({ cause }),
      });
    }, inOurWords),
    forget: ({ token }) => update((phones) => phones.filter((phone) => phone.token !== token)),
  } satisfies PushPort;
});

/** @param start makes the look that the scheduler repeats every few seconds */
export const layer = <E>(start: (port: PushPort) => () => Effect.Effect<void, E>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const scheduler = yield* Scheduler.Scheduler;
      const look = start(yield* makePort);
      yield* scheduler.register("phones", look());
    }),
  );
