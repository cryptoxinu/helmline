// Runs a command away from the person's own files: a temporary home, a scrubbed environment and
// the fork's port. The home is deleted when the command ends.
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { cacheDir } from "./toolchain.mjs";

/** Everything else is dropped, including any credential, CI or upstream variable. */
const PASSED = ["LANG", "LC_ALL", "TERM", "COLUMNS", "LINES", "SHELL", "USER", "LOGNAME", "TZ"];
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
const SIGNAL_EXIT_BASE = 128;

export function isolatedEnvironment({ env, home, port, set = {} }) {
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
    npm_config_store_dir: path.join(cacheDir(env), "pnpm-store"),
    npm_config_cache: path.join(cacheDir(env), "npm"),
    DO_NOT_TRACK: "1",
    FK_ISOLATED: "1",
    T3CODE_PORT: String(port),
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

export async function runIsolated({ argv, port, cwd = process.cwd(), env = process.env }) {
  const { set, command } = parseCommand(argv);
  if (command.length === 0) throw new Error("usage: ./fk run [NAME=value ...] <command>");
  // The real path: macOS hands out a symlinked temporary folder.
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fork-home-")));
  fs.mkdirSync(path.join(home, "tmp"));
  const forwarders = [];
  try {
    const child = spawn(command[0], command.slice(1), {
      cwd,
      env: isolatedEnvironment({ env, home, port, set }),
      stdio: "inherit",
    });
    for (const signal of SIGNALS) {
      const forward = () => child.kill(signal);
      process.on(signal, forward);
      forwarders.push([signal, forward]);
    }
    return await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code, signal) =>
        resolve(signal ? SIGNAL_EXIT_BASE + os.constants.signals[signal] : code),
      );
    });
  } finally {
    for (const [signal, forward] of forwarders) process.off(signal, forward);
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
}
