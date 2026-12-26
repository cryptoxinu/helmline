// The iPhone app: for the simulator, or as an archive that `./fk testflight` signs later. The screens
// are inside the app, so it needs no development server.
import * as fs from "node:fs";
import * as path from "node:path";
import { parsePin, PIN_FILE } from "./git/pin.mjs";
import { NO_TEAM } from "./testflight/check.mjs";
import { runIsolated } from "./run.mjs";
import { cacheDir } from "./toolchain.mjs";

const APP = "apps/mobile";
export const ARCHIVE = "Helmline.xcarchive";

// Without an identity, yet with the app's rights in the signature: Apple's own signature replaces
// it later and takes the rights from there.
const TO_SIGN_LATER = [
  "CODE_SIGN_STYLE=Manual",
  "CODE_SIGN_IDENTITY=-",
  "PROVISIONING_PROFILE_SPECIFIER=",
  "PROVISIONING_PROFILE_REQUIRED=NO",
  "PROVISIONING_PROFILE_SUPPORTED=NO",
  "AD_HOC_CODE_SIGNING_ALLOWED=YES",
  "CODE_SIGNING_REQUIRED=NO",
  `DEVELOPMENT_TEAM=${NO_TEAM}`,
  `AppIdentifierPrefix=${NO_TEAM}.`,
];
// The keychain needs a signature: on a simulator one without an identity is enough.
const FOR_SIMULATOR = [
  "CODE_SIGN_IDENTITY=-",
  "AD_HOC_CODE_SIGNING_ALLOWED=YES",
  "CODE_SIGNING_REQUIRED=NO",
];

/**
 * @param isDemo upstream's screenshot mode: the app pairs with the addresses it is started with
 * @returns the exit code; the app is in `out`
 */
export async function ios({ repo, port, cli, out, isSimulator = false, isDemo = false }) {
  const app = path.join(repo, APP);
  const native = path.join(app, "ios");
  // One folder that the next build reuses; a build from nothing takes many times longer.
  const derived = path.join(cacheDir(process.env), "ios-derived");
  // The phone and the Mac app show the same version.
  const { tag } = parsePin(fs.readFileSync(path.join(repo, PIN_FILE), "utf8"));
  const mode = [
    `${cli.toUpperCase()}_MOBILE_VERSION=${tag.replace(/^v/, "")}`,
    ...(isDemo ? ["EXPO_PUBLIC_SHOWCASE=1"] : []),
  ];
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
  const what = ["-workspace", workspace, "-scheme", scheme, "-configuration", "Release"];
  const xcode = (...rest) =>
    run(["xcodebuild", ...what, "-derivedDataPath", derived, "-quiet", ...rest], native);
  if (!isSimulator) {
    const archive = path.join(out, ARCHIVE);
    fs.rmSync(archive, { recursive: true, force: true });
    const where = ["-destination", "generic/platform=iOS", "-archivePath", archive];
    // Xcode keeps every compiled file by its content, for the next build to take.
    const cached = "COMPILATION_CACHE_ENABLE_CACHING=YES";
    const built = await xcode(...where, ...TO_SIGN_LATER, cached, "archive");
    if (built === 0) console.log(`ios: ${archive}`);
    return built;
  }
  const where = ["-sdk", "iphonesimulator", "-destination", "generic/platform=iOS Simulator"];
  // The simulator runs this computer's own programs; a second kind takes as long again.
  const archs = `ARCHS=${process.arch === "arm64" ? "arm64" : "x86_64"}`;
  const built = await xcode(...where, ...FOR_SIMULATOR, archs, "build");
  if (built !== 0) return built;
  const name = `${scheme}.app`;
  fs.rmSync(path.join(out, name), { recursive: true, force: true });
  fs.cpSync(
    path.join(derived, "Build/Products", "Release-iphonesimulator", name),
    path.join(out, name),
    {
      recursive: true,
      verbatimSymlinks: true,
    },
  );
  console.log(`ios: ${path.join(out, name)}`);
  return 0;
}
