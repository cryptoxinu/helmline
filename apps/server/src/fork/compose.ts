// Everything we add to the server. Take a line out and that feature is gone.
import * as Effect from "effect/Effect";
import * as Function from "effect/Function";
import * as Layer from "effect/Layer";
import * as Auto from "./autopilot/adapters/autoRouting.ts";
import { layerLine, ThreadsInLine } from "./autopilot/adapters/line.ts";
import * as Autopilot from "./autopilot/adapters/orchestrator.ts";
import { makeSweep } from "./autopilot/sweep.ts";
import * as Backup from "./backup/adapters/files.ts";
import * as backup from "./backup/keeper.ts";
import * as Inbox from "./inbox/adapters/orchestrator.ts";
import { makeSweep as makeInbox } from "./inbox/sweep.ts";
import { layer as layerDoor } from "./internet/adapters/door.ts";
import * as Drive from "./drive/adapters/listing.ts";
import { makeKeeper as makeDrives } from "./drive/keeper.ts";
import * as Internet from "./internet/adapters/tailscale.ts";
import * as guard from "./internet/guard.ts";
import { makeKeeper } from "./internet/keeper.ts";
import { launchesThatPlan, threadsThatPlan } from "./plan/adapters/canPlan.ts";
export { buildsInOneStep } from "./plan/adapters/oneStep.ts";
import * as Priority from "./priority/adapters/mac.ts";
import { makeCards } from "./push/cards.ts";
import * as Push from "./push/adapters/server.ts";
import * as Telling from "./push/adapters/telling.ts";
import type { Moment, Notice } from "./push/contract.ts";
import { withoutThoseInLine } from "./push/line.ts";
import { withNotices } from "./push/notices.ts";
import type { PushPort } from "./push/port.ts";
import { makeWatch } from "./push/watch.ts";
import * as Starts from "./starts/adapters/runs.ts";
import { makeSweep as makeStarts } from "./starts/sweep.ts";

/** One look: first what buzzes, then what the Lock Screen shows. */
const tellPhones =
  (
    notices: () => ReadonlyArray<Notice>,
    inLine: ReadonlySet<string>,
    withoutRetried: (moments: ReadonlyArray<Moment>) => Effect.Effect<ReadonlyArray<Moment>>,
  ) =>
  (port: PushPort) => {
    const moments = Effect.flatMap(port.moments, withoutRetried);
    const watch = makeWatch(withNotices(withoutThoseInLine({ ...port, moments }, inLine), notices));
    const cards = makeCards(port);
    return () => watch().pipe(Effect.andThen(cards()));
  };

/** The phones, which also hear about drives. Without them, `() => []` is the first argument. */
const layerPhones = Layer.unwrap(
  Effect.all([Drive.start(makeDrives), ThreadsInLine, Telling.makeWithoutRetried]).pipe(
    Effect.map((told) => Push.layer(tellPhones(...told))),
  ),
).pipe(Layer.provide([Push.layerSessions, Telling.layerRetries, layerLine]));

/** Work that runs in the background beside upstream's own. */
export const layerWorkers = Layer.mergeAll(
  Priority.layer(),
  Autopilot.layer(makeSweep),
  Inbox.layer(makeInbox),
  layerPhones,
  Internet.layer(makeKeeper),
  Backup.layer(backup.makeDaily),
);

/** Ends turns that never start. Apart from the others, as it needs upstream's start service. */
export const layerStarts = Starts.layer(makeStarts);

/** "Claude Auto" among the accounts a phone or the Mac offers, and a real one in its place. */
export { withAuto } from "./autopilot/adapters/autoEntry.ts";
export { importsWithAuto } from "./autopilot/adapters/autoRouting.ts";

/** Thread commands with "Auto" for an account, and with Plan kept by agents that cannot plan. */
export const threadsWithAuto = Function.flow(threadsThatPlan, Auto.threadsWithAuto);
export const launchesWithAuto = Function.flow(launchesThatPlan, Auto.launchesWithAuto);

/** Whether a request came from the internet, for the socket. */
export { FromInternet } from "./internet/adapters/door.ts";

/** A phone's entry in the settings, with the session that wrote it. */
export { phonesFrom } from "./push/adapters/sessions.ts";

/** Sees every request before upstream's routes do. */
export const layerGuard = layerDoor(guard);
