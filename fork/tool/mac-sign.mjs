// Signs the Mac app with a certificate of this Mac. Without one, every build is another program to
// macOS, which then asks again for the keychain and every permission, and holds the app until
// somebody answers. A signed app carries the name of the certificate's owner, so it is asked for.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const KINDS = ["Developer ID Application", "Apple Development"];

/** @returns the hash of the certificate to use, from what `security find-identity` lists */
export function pickCertificate(listed) {
  const found = [...listed.matchAll(/^\s*\d+\) ([0-9A-F]{40}) "([^":]+)/gm)];
  for (const kind of KINDS) {
    const match = found.find(([, , name]) => name === kind);
    if (match) return match[1];
  }
  throw new Error(
    "no certificate to sign with: add your Apple account in Xcode, Settings, Accounts",
  );
}

/** Unpacks the app from the zip into `out` and signs it there. @returns the path of the app */
export function signedCopy({ zip, out, run = execFileSync }) {
  const certificate = pickCertificate(
    run("/usr/bin/security", ["find-identity", "-v", "-p", "codesigning"], { encoding: "utf8" }),
  );
  const folder = path.join(out, "signed");
  fs.rmSync(folder, { recursive: true, force: true });
  run("/usr/bin/ditto", ["-xk", zip, folder]);
  const app = path.join(
    folder,
    fs.readdirSync(folder).find((name) => name.endsWith(".app")),
  );
  run("/usr/bin/codesign", ["--force", "--deep", "--timestamp=none", "--sign", certificate, app]);
  run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app]);
  return app;
}
