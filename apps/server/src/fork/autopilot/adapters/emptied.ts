// The accounts that stopped a thread, in one place for the sweep and for "Auto".
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";

export class EmptiedAccounts extends Context.Service<EmptiedAccounts, Map<string, number>>()(
  "t3/fork/autopilot/adapters/emptied/EmptiedAccounts",
) {}

/** Provided to both by this one reference, so that both get the same map. */
export const layerEmptied = Layer.sync(EmptiedAccounts, () => new Map<string, number>());
