// The pinned formatter and linter, installed once into a cache outside any tree.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { sha256 } from "./transform/tree.mjs";

const CACHE_ENV = "FK_CACHE_DIR";
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

export function cacheDir(env = process.env) {
  return env[CACHE_ENV] ?? path.join(os.homedir(), ".cache", "fork-tool");
}

function installDir(forkDir) {
  const lock = fs.readFileSync(path.join(forkDir, "toolchain/package-lock.json"));
  return path.join(cacheDir(), `toolchain-${sha256(lock).slice(0, 16)}`);
}

/** Installs from the lockfile with scripts blocked. A finished install is moved in whole. */
export function setup(forkDir) {
  const target = installDir(forkDir);
  if (fs.existsSync(target)) return target;
  fs.mkdirSync(cacheDir(), { recursive: true });
  const partial = fs.mkdtempSync(path.join(cacheDir(), "partial-"));
  try {
    for (const name of ["package.json", "package-lock.json"]) {
      fs.copyFileSync(path.join(forkDir, "toolchain", name), path.join(partial, name));
    }
    const run = spawnSync("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
      cwd: partial,
      encoding: "utf8",
    });
    if (run.status !== 0) throw new Error(`npm ci failed: ${run.error?.message ?? run.stderr}`);
    fs.renameSync(partial, target);
  } finally {
    fs.rmSync(partial, { recursive: true, force: true });
  }
  return target;
}

function binary(forkDir, name) {
  const dir = path.join(installDir(forkDir), "node_modules", name);
  if (!fs.existsSync(dir)) throw new Error(`${name} is not installed; run ./fk setup once`);
  return { command: [process.execPath, path.join(dir, "bin", name)], dir };
}

/** The formatter that is part of the base digest: its version and settings must both match. */
export function loadFormatter(forkDir) {
  const settings = readJson(path.join(forkDir, "toolchain/format.json"));
  const { command, dir } = binary(forkDir, settings.formatter);
  const { version } = readJson(path.join(dir, "package.json"));
  if (version !== settings.version) {
    throw new Error(`format.json wants ${settings.version}, the lockfile has ${version}`);
  }
  return { ...settings, command };
}

export const loadLinter = (forkDir) => binary(forkDir, "oxlint").command;
