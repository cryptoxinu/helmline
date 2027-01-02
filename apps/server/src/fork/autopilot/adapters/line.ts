// The threads that wait for their turn to move, in one place for the sweep and for the phones.
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";

export class ThreadsInLine extends Context.Service<ThreadsInLine, Set<string>>()(
  "t3/fork/autopilot/adapters/line/ThreadsInLine",
) {}

/** Provided to both by this one reference, so that both get the same set. */
export const layerLine = Layer.sync(ThreadsInLine, () => new Set<string>());
