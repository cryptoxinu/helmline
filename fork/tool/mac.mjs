// The desktop app for this Mac: built unsigned at the version of the pinned release, then started
// once with a home and a keychain of its own to see that it opens a thread.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { signedCopy } from "./mac-sign.mjs";
import { parsePin, PIN_FILE } from "./git/pin.mjs";
import { runIsolated } from "./run.mjs";
import { cacheDir } from "./toolchain.mjs";

const RUNNER = "node_modules/vite-plus/bin/vp";

/** The Rust compiler for the native helpers: ours when installed, else the one on this machine. */
function rustFolder() {
  const toolchains = path.join(cacheDir(process.env), "rustup/toolchains");
  const [own] = fs.existsSync(toolchains) ? fs.readdirSync(toolchains) : [];
  if (own) return path.join(toolchains, own, "bin");
  return path.dirname(execFileSync("rustup", ["which", "cargo"], { encoding: "utf8" }).trim());
}

/** Starts the app from the zip, the way it looks after installing, without touching the real one. */
async function launch({ repo, zip, isolated }) {
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "fork-mac-"));
  try {
    execFileSync("ditto", ["-xk", zip, scratch]);
    const app = fs.readdirSync(scratch).find((name) => name.endsWith(".app"));
    const programs = path.join(scratch, app, "Contents/MacOS");
    const [program] = fs.readdirSync(programs);
    const starter = path.join(scratch, "start.sh");
    const command = `exec "${path.join(programs, program)}" --use-mock-keychain "$@"`;
    fs.writeFileSync(starter, `#!/bin/sh\n${command}\n`, { mode: 0o755 });
    const check = ["scripts/smoke-desktop-app.ts", "--executable", starter];
    const argv = [process.execPath, ...check, "--artifacts-dir", path.join(scratch, "failed")];
    return await runIsolated({ ...isolated, argv, cwd: repo });
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** @returns the exit code; the disk image and the zip are in `out`, a signed app in `out/signed` */
export async function mac({ repo, port, cli, out, isSigned = false }) {
  const { tag } = parsePin(fs.readFileSync(path.join(repo, PIN_FILE), "utf8"));
  const version = tag.replace(/^v/, "");
  const env = {
    ...process.env,
    PATH: [rustFolder(), process.env.PATH].join(path.delimiter),
  };
  const isolated = { port, cli, env };
  const build = [process.execPath, RUNNER, "run", "dist:desktop:dmg:arm64"];
  const prefix = cli.toUpperCase();
  const set = [`${prefix}_DESKTOP_OUTPUT_DIR=${out}`, `${prefix}_DESKTOP_VERSION=${version}`];
  const code = await runIsolated({ ...isolated, argv: [...set, ...build], cwd: repo });
  if (code !== 0) return code;
  const zip = fs.readdirSync(out).find((name) => name.endsWith(`-${version}-arm64.zip`));
  if (!zip) throw new Error(`the build left no zip in ${out}`);
  const started = await launch({ repo, zip: path.join(out, zip), isolated });
  if (started === 0 && isSigned) console.log(signedCopy({ zip: path.join(out, zip), out }));
  return started;
}
