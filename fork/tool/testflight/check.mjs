// What App Store Connect would refuse, or accept and then break on the phone, found before upload.

/** The archive is made where no team is known; this stands in for it. */
export const NO_TEAM = "TEAMID0000";
export const EXTENSIONS = ["sharing", "widgets"];
const GROUPS = "com.apple.security.application-groups";

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

/**
 * @param bundles what `describe` says of each, the app last
 * @returns what is wrong, one line each
 */
export function problemsOf(bundles, { bundleId, team, build }) {
  const app = bundles.at(-1);
  const found = [];
  const expect = (isRight, line) => isRight || found.push(line);
  const ids = bundles.map(({ id }) => id).sort();
  const expected = [bundleId, ...EXTENSIONS.map((name) => `${bundleId}.${name}`)].sort();
  expect(same(ids, expected), `holds ${ids.join(", ")}; expected ${expected.join(", ")}`);
  for (const { name, id, version, build: own, rights } of bundles) {
    expect(version === app.version, `${name}: version ${version}, the app has ${app.version}`);
    expect(own === String(build), `${name}: build ${own}, expected ${build}`);
    expect(same(rights[GROUPS], [`group.${bundleId}`]), `${name}: not in the shared app group`);
    for (const group of rights["keychain-access-groups"] ?? [])
      expect(group.startsWith(`${team}.`), `${name}: keychain group ${group} is not the team's`);
    expect(!JSON.stringify(rights).includes(NO_TEAM), `${id}: still has the stand-in team`);
  }
  expect(app.rights["aps-environment"] === "production", "the app cannot get messages from Apple");
  expect(app.exempt === false, "the app does not say that it has no encryption of its own");
  expect(app.hasIcon, "the app has no icon");
  expect(app.hasPrivacyList, "the app has no privacy list");
  return found;
}
