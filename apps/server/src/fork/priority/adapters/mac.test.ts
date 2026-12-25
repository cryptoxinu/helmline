// oxlint-disable-next-line effecttsgo/node-builtin-import -- asks the system about this very process.
import * as NodeChildProcess from "node:child_process";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeModule from "node:module";
import { layer } from "./mac.ts";

const startOn = (platform: NodeJS.Platform, ask?: () => number) =>
  Effect.scoped(Layer.build(layer(ask))).pipe(
    Effect.provideService(HostProcess.Platform, platform),
  );

it.effect("a Mac is asked once, another system never", () =>
  Effect.gen(function* () {
    let asked = 0;
    const ask = () => {
      asked += 1;
      return 0;
    };
    yield* startOn("linux", ask);
    yield* startOn("win32", ask);
    assert.strictEqual(asked, 0);
    yield* startOn("darwin", ask);
    assert.strictEqual(asked, 1);
  }),
);

it.effect("the app starts also when macOS says no or the call cannot be made", () =>
  Effect.gen(function* () {
    yield* startOn("darwin", () => 5);
    yield* startOn("darwin", () => {
      throw new Error("no such library");
    });
  }),
);

/** Not in the public headers, and counted otherwise than in <mach/task_policy.h>. */
const PRIO_DARWIN_ROLE = 6;
const PRIO_DARWIN_ROLE_UI_NON_FOCAL = 4;

/** The role itself: the number that `ps` shows for it goes down whenever the process was busy. */
const roleOf = (pid: number): number => {
  const koffi = NodeModule.createRequire(import.meta.url)("koffi") as typeof import("koffi");
  const system = koffi.load("/usr/lib/libSystem.B.dylib");
  return system.func("int getpriority(int, unsigned int)")(PRIO_DARWIN_ROLE, pid) as number;
};

it.effect("on a Mac this process gets the role of an open app, those it starts do not", () =>
  Effect.gen(function* () {
    if ((yield* HostProcess.Platform) !== "darwin") return;
    yield* startOn("darwin");
    assert.strictEqual(roleOf(process.pid), PRIO_DARWIN_ROLE_UI_NON_FOCAL);
    const child = NodeChildProcess.spawn("/bin/sleep", ["5"]);
    assert.strictEqual(roleOf(child.pid ?? 0), 0);
    child.kill();
  }),
);
