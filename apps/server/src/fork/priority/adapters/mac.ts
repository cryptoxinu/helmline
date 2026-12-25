// The server's place among all processes of a Mac, by the call that macOS has for it.
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeModule from "node:module";

/** In <mach/task_policy.h>: which policy to set, and the place of an app that is open but not in front. */
const TASK_CATEGORY_POLICY = 1;
const TASK_BACKGROUND_APPLICATION = 2;

const EVENLY = "the server shares the processor evenly with its agents";

const requireForKoffi = NodeModule.createRequire(import.meta.url);

/** @returns the kernel's answer; 0 is yes */
const askMac = (): number => {
  const koffi = requireForKoffi("koffi") as typeof import("koffi");
  const system = koffi.load("/usr/lib/libSystem.B.dylib");
  const self = system.func("unsigned int mach_task_self()");
  const setPolicy = system.func("int task_policy_set(unsigned int, int, int*, unsigned int)");
  return setPolicy(self(), TASK_CATEGORY_POLICY, [TASK_BACKGROUND_APPLICATION], 1) as number;
};

/** Asks once. The app starts whatever the answer is. */
export const layer = (ask: () => number = askMac) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      if ((yield* HostProcess.Platform) !== "darwin") return;
      const answer = yield* Effect.sync(ask);
      if (answer !== 0) yield* Effect.logWarning(EVENLY, { answer });
    }).pipe(
      // Also what a missing library throws.
      Effect.catchCause((cause) => Effect.logWarning(EVENLY, { cause })),
    ),
  );
