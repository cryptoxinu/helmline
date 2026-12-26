// Asking a drive with `ls`, and which folders matter, from upstream's projects and settings.
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect waits for a process it started, and one that hangs on a drive cannot be ended.
import * as NodeChildProcess from "node:child_process";
import type * as NodeNet from "node:net";
import * as Effect from "effect/Effect";
import * as ProjectStore from "../../../orchestration-v2/ProjectStore.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import type { Answer, Notice } from "../contract.ts";
import { DriveError, type DrivePort } from "../port.ts";

const INTERRUPTED = "Interrupted system call";

/** @param inTest what stands in for `ls`, and whom to tell that the process ended */
export const ask = (
  drive: string,
  inTest: { readonly command?: string; readonly onEnd?: () => void } = {},
) =>
  Effect.sync(() => {
    let answer: Answer | null = null;
    let complaint = "";
    const child = NodeChildProcess.spawn(inTest.command ?? "/bin/ls", ["-f", drive], {
      // Not where the server happens to be, which may be the drive itself.
      cwd: "/",
      env: { LC_ALL: "C" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    // A process that does not start says nothing about the drive; nor does a drive that is gone.
    child.once("error", () => {
      answer = "unknown";
      inTest.onEnd?.();
    });
    // Out of file handles there is no pipe, which the types do not say.
    const stderr = child.stderr as NodeNet.Socket | undefined;
    stderr?.setEncoding("utf8").on("data", (text: string) => {
      complaint = (complaint + text).slice(-1000);
    });
    child.once("close", (code) => {
      if (complaint.includes(INTERRUPTED)) answer = "interrupted";
      else answer = code === 0 ? "fine" : "unknown";
      inTest.onEnd?.();
    });
    // The app can quit while it hangs.
    child.unref();
    stderr?.unref();
    return () => answer;
  });

export const makePort = Effect.gen(function* () {
  const projects = yield* ProjectStore.ProjectStoreV2;
  const settings = yield* ServerSettings.ServerSettingsService;
  return {
    folders: Effect.gen(function* () {
      const { worktreesDirectory } = yield* settings.getSettings;
      const shells = yield* projects.listShells();
      return [worktreesDirectory, ...shells.map(({ workspaceRoot }) => workspaceRoot)];
    }).pipe(Effect.mapError((cause) => new DriveError({ cause }))),
    ask: (drive: string) => ask(drive),
  } satisfies DrivePort;
});

interface Keeper {
  readonly look: () => Effect.Effect<void>;
  readonly notices: () => ReadonlyArray<Notice>;
}

/** Starts looking every few seconds. @returns what a person should know now */
export const start = Effect.fnUntraced(function* (makeKeeper: (port: DrivePort) => Keeper) {
  const scheduler = yield* Scheduler.Scheduler;
  const { look, notices } = makeKeeper(yield* makePort);
  yield* scheduler.register("drives", Effect.suspend(look));
  return notices;
});
