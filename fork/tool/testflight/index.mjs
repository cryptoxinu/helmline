// `./fk testflight`: takes the archive that GitHub built, gives it the team and the next build
// number, checks it, and lets Xcode sign it and hand it to Apple. The key stays on this Mac.
import { execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { ARCHIVE } from "../ios.mjs";
import { runIsolated } from "../run.mjs";
import { connect } from "./apple.mjs";
import * as bundles from "./bundles.mjs";
import { NO_TEAM, problemsOf } from "./check.mjs";

const ARTIFACT = "iphone-archive";
const KEY_FILE = /^AuthKey_([A-Z0-9]+)\.p8$/;
const TEAM = /^[A-Z0-9]{10}$/;
/** The exit code of a command that Ctrl-C ended. */
const STOPPED = 130;
/** Ctrl-C, a stopped process, a closed terminal. */
const STOPS = ["SIGINT", "SIGTERM", "SIGHUP"];
/** For a rehearsal: nothing leaves this Mac, so any will do. */
const REHEARSAL = { team: "REHEARSAL0", build: 1 };

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" }).trim();

/**
 * @param isOurs whether the commit is on the published `main`: nothing else gets signed in your name
 * @returns the build that made the newest such archive that GitHub still has, on whichever branch it began
 */
export function newestRun(artifacts, isOurs) {
  const [newest] = artifacts
    .filter(({ expired }) => !expired)
    // Not what a pull request from somebody's copy of the repository built.
    .filter(({ workflow_run: run }) => run && run.head_repository_id === run.repository_id)
    .filter(({ workflow_run: run }) => isOurs(run.head_sha))
    .sort((left, right) => right.created_at.localeCompare(left.created_at));
  if (!newest)
    throw new Error(
      "GitHub has no iPhone archive of a commit on main; fetch, or start the iPhone app build on main",
    );
  return { id: newest.workflow_run.id, headSha: newest.workflow_run.head_sha };
}

const isOnMain = (sha) =>
  spawnSync("git", ["merge-base", "--is-ancestor", sha, "origin/main"], {
    cwd: import.meta.dirname,
  }).status === 0;

/** The archive that GitHub made from exactly one commit of `main`. */
function download(repo, folder) {
  const list = gh("api", `repos/${repo}/actions/artifacts?name=${ARTIFACT}&per_page=100`);
  const run = newestRun(JSON.parse(list).artifacts, isOnMain);
  gh("run", "download", String(run.id), "-R", repo, "-n", ARTIFACT, "-D", folder);
  execFileSync("ditto", ["-xk", path.join(folder, "archive.zip"), folder]);
  console.log(`archive: GitHub's build of ${run.headSha.slice(0, 10)}`);
  return path.join(folder, ARCHIVE);
}

/** Gives every part of the archive the team and the build number, and checks the result. */
export function prepare(archive, { bundleId, team, build }) {
  const parts = bundles.bundlesIn(archive);
  for (const bundle of parts) {
    const rights = bundles.entitlementsOf(bundle).replaceAll(NO_TEAM, team);
    bundles.setPlistText(path.join(bundle, "Info.plist"), "CFBundleVersion", String(build));
    bundles.signAdHoc(bundle, rights);
  }
  const about = path.join(archive, "Info.plist");
  bundles.setPlistText(about, "ApplicationProperties.Team", team);
  bundles.setPlistText(about, "ApplicationProperties.CFBundleVersion", String(build));
  const problems = problemsOf(parts.map(bundles.describe), { bundleId, team, build });
  if (problems.length > 0) throw new Error(`the archive is not right:\n  ${problems.join("\n  ")}`);
  return bundles.describe(parts.at(-1)).version;
}

const exportOptions = (team) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>destination</key><string>upload</string>
<key>method</key><string>app-store-connect</string>
<key>signingStyle</key><string>automatic</string>
<key>teamID</key><string>${team}</string>
<key>manageAppVersionAndBuildNumber</key><false/>
<key>testFlightInternalTestingOnly</key><true/>
<key>uploadSymbols</key><true/>
</dict></plist>
`;

/** Xcode calls tools like rsync by name and breaks on another version of them, such as Homebrew's. */
const APPLES_TOOLS = "PATH=/usr/bin:/bin:/usr/sbin:/sbin";

/** Apple signs with a certificate that it keeps itself, so none has to be on this Mac. */
function upload({ archive, folder, team, key, port, cli }) {
  const options = path.join(folder, "options.plist");
  fs.writeFileSync(options, exportOptions(team));
  const what = ["-exportArchive", "-archivePath", archive, "-exportOptionsPlist", options];
  const login = ["-authenticationKeyPath", key.file, "-authenticationKeyID", key.keyId];
  const rest = ["-authenticationKeyIssuerID", key.issuer, "-allowProvisioningUpdates"];
  const argv = [
    APPLES_TOOLS,
    "xcodebuild",
    ...what,
    "-exportPath",
    path.join(folder, "out"),
    ...login,
    ...rest,
  ];
  return runIsolated({ argv, port, cli });
}

function readKey(file, issuer) {
  const keyId = KEY_FILE.exec(path.basename(file ?? ""))?.[1];
  if (!keyId || !issuer)
    throw new Error("testflight needs --key <AuthKey_….p8, as downloaded> and --issuer <id>");
  return { file: path.resolve(file), keyId, issuer, pem: fs.readFileSync(file, "utf8") };
}

/** @returns the exit code */
export async function testflight({ identity, values }) {
  const { name, bundleId, repo, cli, defaultPort: port } = identity;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "fork-release-"));
  const clean = () => fs.rmSync(folder, { recursive: true, force: true });
  // For the time that Apple looks through the app. During the upload `./fk run` passes it on and waits.
  const stop = () => process.exit(STOPPED);
  const listen = () => STOPS.forEach((signal) => process.on(signal, stop));
  const ignore = () => STOPS.forEach((signal) => process.off(signal, stop));
  process.once("exit", clean);
  listen();
  const fetchArchive = () => {
    if (!values.archive) return download(repo, folder);
    // A copy, so that the same archive can be used again.
    const copy = path.join(folder, ARCHIVE);
    execFileSync("ditto", [path.resolve(values.archive), copy]);
    return copy;
  };
  try {
    if (values.rehearse) {
      const version = prepare(fetchArchive(), { bundleId, ...REHEARSAL });
      console.log(`rehearsal: ${version} is ready to be signed; nothing was sent`);
      return 0;
    }
    const { team } = values;
    if (!TEAM.test(team ?? "")) throw new Error("testflight needs --team <the ten-letter team id>");
    const key = readKey(values.key, values.issuer);
    const apple = connect(key);
    const app = await apple.appId(bundleId, name);
    const build = await apple.nextBuild(app);
    const archive = fetchArchive();
    const version = prepare(archive, { bundleId, team, build });
    ignore();
    const code = await upload({ archive, folder, team, key, port, cli });
    listen();
    if (code !== 0) return code;
    console.log(`sent ${version} (${build}); Apple looks through it, which takes some minutes`);
    await apple.untilReady(app, build);
    console.log(`TestFlight has ${version} (${build})`);
    return 0;
  } finally {
    process.off("exit", clean);
    ignore();
    clean();
  }
}
