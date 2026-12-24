// Runs a command away from the person's own files: a temporary home, a scrubbed environment and
// the fork's port. The home is deleted when the command ends.
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { cacheDir } from "./toolchain.mjs";

/** Everything else is dropped, including any credential, CI or upstream variable. */
const PASSED = ["LANG", "LC_ALL", "TERM", "COLUMNS", "LINES", "SHELL", "USER", "LOGNAME", "TZ"];
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
const SIGNAL_EXIT_BASE = 128;
const GRACE_MS = 3000;
const POLL_MS = 50;

export function isolatedEnvironment({ env, home, port, cli, set = {} }) {
  const passed = Object.fromEntries(PASSED.filter((k) => env[k]).map((k) => [k, env[k]]));
  const tmp = path.join(home, "tmp");
  return {
    ...passed,
    PATH: [path.dirname(process.execPath), env.PATH].filter(Boolean).join(path.delimiter),
    HOME: home,
    TMPDIR: tmp,
    XDG_CONFIG_HOME: path.join(home, ".config"),
    XDG_CACHE_HOME: path.join(home, ".cache"),
    XDG_DATA_HOME: path.join(home, ".local/share"),
    XDG_STATE_HOME: path.join(home, ".local/state"),
    // Downloaded packages only; shared between runs so that an install is not repeated.
    // pnpm 11 and later read only names with its own prefix.
    pnpm_config_store_dir: path.join(cacheDir(env), "pnpm-store"),
    npm_config_cache: path.join(cacheDir(env), "npm"),
    PLAYWRIGHT_BROWSERS_PATH: path.join(cacheDir(env), "browsers"),
    // Downloaded crates, for the desktop app's native helpers.
    CARGO_HOME: path.join(cacheDir(env), "cargo"),
    // Downloaded native libraries, for the phone app.
    CP_HOME_DIR: path.join(cacheDir(env), "cocoapods"),
    COCOAPODS_DISABLE_STATS: "true",
    DO_NOT_TRACK: "1",
    FK_ISOLATED: "1",
    [`${cli.toUpperCase()}_PORT`]: String(port),
    ...set,
  };
}

/** Leading `NAME=value` arguments are set for the command; tests use them to plant a variable. */
export function parseCommand(argv) {
  const set = {};
  let i = 0;
  for (; i < argv.length && /^[A-Za-z_]\w*=/.test(argv[i]); i++) {
    const at = argv[i].indexOf("=");
    set[argv[i].slice(0, at)] = argv[i].slice(at + 1);
  }
  return { set, command: argv.slice(i) };
}

/** Signals a process group; false when nothing is left in it. */
function signalGroup(group, signal) {
  try {
    process.kill(-group, signal);
    return true;
  } catch (error) {
    // EPERM on macOS means that only finished processes are left.
    if (error.code === "ESRCH" || error.code === "EPERM") return false;
    throw error;
  }
}

/** Ends whatever the command left running, so that nothing still uses the deleted home. */
async function endGroup(group) {
  if (!signalGroup(group, "SIGTERM")) return;
  const deadline = performance.now() + GRACE_MS;
  while (signalGroup(group, 0)) {
    if (performance.now() > deadline) {
      signalGroup(group, "SIGKILL");
      return;
    }
    await sleep(POLL_MS);
  }
}

/**
 * @param log a file for the command's output, which otherwise goes to the terminal
 * @param signal ends the command from our own code
 */
export async function runIsolated({
  argv,
  port,
  cli,
  log,
  signal,
  cwd = process.cwd(),
  env = process.env,
}) {
  const { set, command } = parseCommand(argv);
  if (command.length === 0) throw new Error("usage: ./fk run [NAME=value ...] <command>");
  // The real path: macOS hands out a symlinked temporary folder.
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fork-home-")));
  fs.mkdirSync(path.join(home, "tmp"));
  const forwarders = [];
  const output = log === undefined ? "inherit" : fs.openSync(log, "w");
  let group;
  try {
    const child = spawn(command[0], command.slice(1), {
      cwd,
      env: isolatedEnvironment({ env, home, port, cli, set }),
      // Its own process group, so that its whole family can be ended. It gets no input.
      stdio: ["ignore", output, output],
      detached: true,
    });
    group = child.pid;
    signal?.addEventListener("abort", () => signalGroup(child.pid, "SIGTERM"), { once: true });
    for (const name of SIGNALS) {
      const forward = () => signalGroup(child.pid, name);
      process.on(name, forward);
      forwarders.push([name, forward]);
    }
    return await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, endedBy) =>
        resolve(endedBy ? SIGNAL_EXIT_BASE + os.constants.signals[endedBy] : code),
      );
    });
  } finally {
    if (group !== undefined) await endGroup(group);
    for (const [name, forward] of forwarders) process.off(name, forward);
    if (log !== undefined) fs.closeSync(output);
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
}
