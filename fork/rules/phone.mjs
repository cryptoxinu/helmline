// The phone app without upstream's company account: nothing that only its owner could sign.
import { anchored } from "./identity-edits.mjs";

const CONFIG = "apps/mobile/app.config.ts";

export const edits = (n) => [
  // The team that signs is given at build time and never stored here.
  anchored(
    "phone-team",
    CONFIG,
    /appleTeamId: ("[A-Z0-9]{10}")/,
    `appleTeamId: repoEnv.${n.envPrefix}APPLE_TEAM_ID ?? $1`,
  ),
  // Links on a website of upstream's, and signing in to it with an Apple account.
  anchored("phone-domains", CONFIG, /^ {4}associatedDomains: \[\n[^\]]*\],\n/m, ""),
  anchored("phone-sign-in", CONFIG, "appleSignIn: !isIosPersonalTeamBuild", "appleSignIn: false"),
  anchored(
    "test-phone-domains",
    "apps/mobile/app.config.test.ts",
    /^ *expect\(config\.ios\?\.associatedDomains\)[^\n]*\n/m,
    "",
  ),
];
