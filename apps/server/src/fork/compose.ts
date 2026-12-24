// Everything we add to the server. Take a line out and that feature is gone.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Autopilot from "./autopilot/adapters/orchestrator.ts";
import { makeSweep } from "./autopilot/sweep.ts";
import * as Backup from "./backup/adapters/files.ts";
import * as backup from "./backup/keeper.ts";
import * as Inbox from "./inbox/adapters/orchestrator.ts";
import { makeSweep as makeInbox } from "./inbox/sweep.ts";
import { layer as layerDoor } from "./internet/adapters/door.ts";
import * as Internet from "./internet/adapters/tailscale.ts";
import * as guard from "./internet/guard.ts";
import { makeKeeper } from "./internet/keeper.ts";
import { makeCards } from "./push/cards.ts";
import * as Push from "./push/adapters/server.ts";
import type { PushPort } from "./push/port.ts";
import { makeWatch } from "./push/watch.ts";

/** One look: first what buzzes, then what the Lock Screen shows. */
const tellPhones = (port: PushPort) => {
  const watch = makeWatch(port);
  const cards = makeCards(port);
  return () => watch().pipe(Effect.andThen(cards()));
};

/** Work that runs in the background beside upstream's own. */
export const layerWorkers = Layer.mergeAll(
  Autopilot.layer(makeSweep),
  Inbox.layer(makeInbox),
  Push.layer(tellPhones),
  Internet.layer(makeKeeper),
  Backup.layer(backup.makeDaily),
);

/** The way back: a copy of the database as the last build left it. */
export const copyBeforeUpgrade = Backup.makePort.pipe(Effect.flatMap(backup.copyBeforeUpgrade));

/** "Claude Auto" among the accounts a phone or the Mac offers, and a real one in its place. */
export { withAuto } from "./autopilot/adapters/autoEntry.ts";
export {
  importsWithAuto,
  launchesWithAuto,
  threadsWithAuto,
} from "./autopilot/adapters/autoRouting.ts";

/** Sees every request before upstream's routes do. */
export const layerGuard = layerDoor(guard);
