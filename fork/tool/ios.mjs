// The iPhone app, unsigned: for the simulator, or for a phone to be signed later. The screens are
// inside the app, so it needs no development server.
import * as fs from "node:fs";
import * as path from "node:path";
import { runIsolated } from "./run.mjs";
import { cacheDir } from "./toolchain.mjs";

const APP = "apps/mobile";

/**
 * @param isDemo upstream's screenshot mode: the app pairs with the addresses it is started with
 * @returns the exit code; the app is in `out`
 */
export async function ios({ repo, port, cli, out, isSimulator = false, isDemo = false }) {
  const app = path.join(repo, APP);
  const native = path.join(app, "ios");
  // One folder that the next build reuses; a build from nothing takes many times longer.
  const derived = path.join(cacheDir(process.env), "ios-derived");
  const mode = isDemo ? ["EXPO_PUBLIC_SHOWCASE=1"] : [];
  const run = (argv, cwd = app) =>
    runIsolated({
      argv: ["APP_VARIANT=production", "EXPO_NO_GIT_STATUS=1", ...mode, ...argv],
      port,
      cli,
      cwd,
    });

  const expo = [process.execPath, "node_modules/expo/bin/cli"];
  const prepared = await run([...expo, "prebuild", "--clean", "--platform", "ios", "--no-install"]);
  if (prepared !== 0) return prepared;
  const pods = await run(["pod", "install"], native);
  if (pods !== 0) return pods;

  const workspace = fs.readdirSync(native).find((name) => name.endsWith(".xcworkspace"));
  const scheme = path.basename(workspace, ".xcworkspace");
  const sdk = isSimulator ? "iphonesimulator" : "iphoneos";
  // The keychain needs a signature: on a simulator one without an identity is enough.
  const signing = isSimulator
    ? ["CODE_SIGN_IDENTITY=-", "AD_HOC_CODE_SIGNING_ALLOWED=YES", "CODE_SIGNING_REQUIRED=NO"]
    : ["CODE_SIGNING_ALLOWED=NO"];
  const what = ["-workspace", workspace, "-scheme", scheme, "-configuration", "Release"];
  const target = `generic/platform=iOS${isSimulator ? " Simulator" : ""}`;
  const where = ["-sdk", sdk, "-destination", target, "-derivedDataPath", derived];
  const built = await run(["xcodebuild", ...what, ...where, "-quiet", ...signing, "build"], native);
  if (built !== 0) return built;
  const name = `${scheme}.app`;
  fs.rmSync(path.join(out, name), { recursive: true, force: true });
  fs.cpSync(path.join(derived, "Build/Products", `Release-${sdk}`, name), path.join(out, name), {
    recursive: true,
    verbatimSymlinks: true,
  });
  console.log(`ios: ${path.join(out, name)}`);
  return 0;
}
