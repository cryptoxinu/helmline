// The files that a machine writes from the rest of the tree: the lockfile, the web app's route
// tree, the phone's colours and its look back at the year. The translation catalogs belong to the base, where the transform keeps them in step.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { runIsolated } from "./run.mjs";

const WEB = "apps/web";
const PHONE = "apps/mobile";

/** The package manager at the version the tree pins, downloaded once. */
function packageManager(root) {
  const { packageManager: pinned } = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  return ["npx", "--yes", pinned.split("+")[0]];
}

const pnpm = (root, identity, args) =>
  runIsolated({
    argv: [...packageManager(root), ...args],
    cwd: root,
    port: identity.defaultPort,
    cli: identity.cli,
  });

/** Installs exactly what the lockfile says. */
export const install = (root, identity) =>
  pnpm(root, identity, ["install", "--frozen-lockfile", "--prefer-offline"]);

/** Every `name@version` a lockfile resolves. */
export const packagesOf = (lockfile) =>
  new Set(
    [...lockfile.matchAll(/\npackages:([^]*?)\nsnapshots:/g)].flatMap(
      ([, section]) => section.match(/(?<=^ {2}'?)[^\s'][^']*?(?='?:$)/gm) ?? [],
    ),
  );

async function writeRouteTree(root) {
  const web = path.join(root, WEB);
  // The generator is a dependency of the plugin that the web app declares.
  const fromWeb = createRequire(path.join(web, "package.json"));
  const fromPlugin = createRequire(fromWeb.resolve("@tanstack/router-plugin/vite"));
  const generatorFile = fromPlugin.resolve("@tanstack/router-generator");
  const { Generator, getConfig } = await import(pathToFileURL(generatorFile).href);
  await new Generator({ config: getConfig({ autoCodeSplitting: true }, web), root: web }).run();
}

/** @returns the packages that upstream's lockfile has and ours does not, and the other way round */
export async function regenerate(root, identity) {
  const lockfile = path.join(root, "pnpm-lock.yaml");
  const before = packagesOf(fs.readFileSync(lockfile, "utf8"));
  const code = await pnpm(root, identity, [
    "install",
    "--lockfile-only",
    "--ignore-scripts",
    "--no-frozen-lockfile",
  ]);
  if (code !== 0) throw new Error("the lockfile could not be written");
  if ((await install(root, identity)) !== 0) throw new Error("the new lockfile does not install");
  await writeRouteTree(root);
  if ((await pnpm(root, identity, ["--dir", PHONE, "run", "generate"])) !== 0)
    throw new Error("the phone's colours could not be written");
  if ((await pnpm(root, identity, ["exec", "node", "scripts/generate-mobile-wrapped.ts"])) !== 0)
    throw new Error("the phone's look back at the year could not be written");
  const after = packagesOf(fs.readFileSync(lockfile, "utf8"));
  const changed = execFileSync("git", ["-C", root, "diff", "--name-only"], { encoding: "utf8" });
  return {
    added: [...after].filter((name) => !before.has(name)),
    removed: [...before].filter((name) => !after.has(name)),
    changed: changed.split("\n").filter(Boolean),
  };
}
