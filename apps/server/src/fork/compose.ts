// Everything we add to the server. Take a line out and that feature is gone.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Autopilot from "./autopilot/adapters/orchestrator.ts";
import { makeSweep } from "./autopilot/sweep.ts";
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
export const layerWorkers = Layer.mergeAll(Autopilot.layer(makeSweep), Push.layer(tellPhones));
