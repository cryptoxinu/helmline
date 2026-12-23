// The app and its extensions inside an Xcode archive: what they are called, what they may do, and
// their signatures. Only macOS has the tools for this.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const read = (command, ...args) => execFileSync(command, args, { encoding: "utf8", stdio: "pipe" });

const childrenOf = (folder, ending) =>
  fs.existsSync(folder)
    ? fs
        .readdirSync(folder)
        .filter((name) => name.endsWith(ending))
        .map((name) => path.join(folder, name))
    : [];

/** @returns the extensions, then the app: the order in which they have to be signed */
export function bundlesIn(archive) {
  const apps = childrenOf(path.join(archive, "Products/Applications"), ".app");
  if (apps.length !== 1) throw new Error(`${archive} holds ${apps.length} apps, expected one`);
  return [...childrenOf(path.join(apps[0], "PlugIns"), ".appex"), apps[0]];
}

/** One value of a property list, or undefined. */
export function plistValue(file, key) {
  try {
    return JSON.parse(read("plutil", "-extract", key, "json", "-o", "-", file));
  } catch {
    try {
      // A single text or number is not a JSON document, so it has another way out.
      const text = read("plutil", "-extract", key, "raw", "-o", "-", file).trim();
      return text === "true" ? true : text === "false" ? false : text;
    } catch {
      return undefined;
    }
  }
}

export const setPlistText = (file, key, value) =>
  read("plutil", "-replace", key, "-string", value, file);

/** The rights the bundle was signed with, as the text of a property list. */
export const entitlementsOf = (bundle) =>
  read("codesign", "-d", "--entitlements", "-", "--xml", bundle);

/** Signs without an identity, which keeps the rights for Xcode to read when it signs for real. */
export function signAdHoc(bundle, entitlements) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "fork-sign-"));
  try {
    const file = path.join(folder, "entitlements.plist");
    fs.writeFileSync(file, entitlements);
    const rights = ["--entitlements", file, "--generate-entitlement-der"];
    read("codesign", "--force", "--sign", "-", "--timestamp=none", ...rights, bundle);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** Property lists of rights hold no dates or data, so all of them can be read this way. */
export function parsePlist(text) {
  return JSON.parse(
    execFileSync("plutil", ["-convert", "json", "-o", "-", "-"], { input: text, encoding: "utf8" }),
  );
}

export function describe(bundle) {
  const info = path.join(bundle, "Info.plist");
  return {
    name: path.basename(bundle),
    id: plistValue(info, "CFBundleIdentifier"),
    version: plistValue(info, "CFBundleShortVersionString"),
    build: plistValue(info, "CFBundleVersion"),
    exempt: plistValue(info, "ITSAppUsesNonExemptEncryption"),
    hasIcon: plistValue(info, "CFBundleIcons") !== undefined,
    hasPrivacyList: fs.existsSync(path.join(bundle, "PrivacyInfo.xcprivacy")),
    rights: parsePlist(entitlementsOf(bundle)),
  };
}
