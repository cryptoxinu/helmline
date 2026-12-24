// The hooks of the switch that lets a paired phone in from the internet; see `fork/internet`.
import { anchored } from "./identity-edits.mjs";

const SIGN_IN = "apps/server/src/auth/http.ts";
const SOCKET = "apps/server/src/ws.ts";
const MAC_PAGE = "apps/web/src/components/settings/ConnectionsSettings.tsx";
const PHONE_PAGE = "apps/mobile/src/features/settings/SettingsEnvironmentsRouteScreen.tsx";

const after = (id, file, line, more) => anchored(id, file, line, `${line}${more}`);

export const edits = [
  after(
    "internet-pairing-import",
    SIGN_IN,
    'import { requestUrl } from "../requestUrl.ts";\n',
    'import { FromInternet } from "../fork/internet/adapters/door.ts";\n',
  ),
  // One address both renews a phone's key and takes a pairing code. The second needs Tailscale.
  anchored(
    "internet-pairs-nobody",
    SIGN_IN,
    "            return yield* serverAuth.exchangeBootstrapCredentialForAccessToken(\n",
    `            if (yield* FromInternet) return yield* failEnvironmentAuthInvalid("invalid_credential");
            return yield* serverAuth.exchangeBootstrapCredentialForAccessToken(\n`,
  ),
  after(
    "internet-socket-import",
    SOCKET,
    'import { failEnvironmentAuthInvalid, failEnvironmentInternal } from "./auth/http.ts";\n',
    'import { FromInternet } from "./fork/internet/adapters/door.ts";\n',
  ),
  // A ticket that was made inside Tailscale without a phone's key would work for whoever holds it.
  anchored(
    "internet-socket-needs-key",
    SOCKET,
    "      // Desktop bootstrap sessions connect to their own backend, including same-machine WSL.\n",
    `      if (session.proofKeyThumbprint === undefined && (yield* FromInternet))
        return yield* failEnvironmentAuthInvalid("invalid_credential");
      // Desktop bootstrap sessions connect to their own backend, including same-machine WSL.\n`,
  ),
  after(
    "internet-mac-import",
    MAC_PAGE,
    'import { hasCloudPublicConfig } from "~/cloud/publicConfig";\n',
    'import { ConnectionExtras } from "../../fork/compose";\n',
  ),
  anchored(
    "internet-mac-switch",
    MAC_PAGE,
    `            {isPrimaryAccess && accessEnvironment ? (
              <LocalEnvironmentMcpUrlRow`,
    `            {accessServerConfig && canWriteAccess ? (
              <ConnectionExtras
                environmentId={accessEnvironmentId}
                settings={accessServerConfig.settings}
              />
            ) : null}
            {isPrimaryAccess && accessEnvironment ? (
              <LocalEnvironmentMcpUrlRow`,
  ),
  after(
    "internet-phone-import",
    PHONE_PAGE,
    'import { useAtomCommand } from "../../state/use-atom-command";\n',
    'import { EnvironmentsExtras } from "../../fork/compose";\n',
  ),
  anchored(
    "internet-phone-switch",
    PHONE_PAGE,
    "        <PullRequestRoutingSettings />\n",
    "        <EnvironmentsExtras />\n        <PullRequestRoutingSettings />\n",
  ),
];
