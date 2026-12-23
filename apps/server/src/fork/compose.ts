// Everything we add to the server. Take a line out and that feature is gone.
import * as Layer from "effect/Layer";
import * as Autopilot from "./autopilot/adapters/orchestrator.ts";
import { makeSweep } from "./autopilot/sweep.ts";

/** Work that runs in the background beside upstream's own. */
export const layerWorkers = Layer.mergeAll(Autopilot.layer(makeSweep));
