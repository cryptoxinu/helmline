// Where the server itself calls into ours: `apps/server/src/fork/compose.ts`.
import { anchored } from "./identity-edits.mjs";

const SERVER = "apps/server/src/server.ts";
const START = "apps/desktop/src/backend/DesktopBackendConfiguration";
const after = (id, line, more) => anchored(id, SERVER, line, `${line}${more}`);

export const edits = [
  after(
    "server-import",
    'import * as HostProcess from "@t3tools/shared/HostProcess";\n',
    'import * as ForkServer from "./fork/compose.ts";\n',
  ),
  // Outside everything else, so that nothing answers a stranger first; see `fork/internet`.
  after(
    "internet-guard",
    "  Layer.provide(ServerHttp.layerHttpCompression),\n",
    "  Layer.provide(ForkServer.layerGuard.pipe(Layer.provide(layerServerSettings))),\n",
  ),
  // After the lock on this home, before anything opens the database; see `fork/backup`.
  after(
    "backup-before-upgrade",
    "    const ownership = yield* ServerOwnership.acquireServerOwnership(config.serverRuntimeStatePath);\n",
    "    yield* ForkServer.copyBeforeUpgrade;\n",
  ),
  // The certificates that the computer trusts, as in a browser. A virus scanner or a company network
  // that signs connections again would otherwise cut the server off from the internet.
  anchored(
    "system-certificates",
    `${START}.ts`,
    '      args: [\n        ...(environment.isPackaged ? ["--require"',
    '      args: [\n        "--use-system-ca",\n        ...(environment.isPackaged ? ["--require"',
  ),
  anchored(
    "test-system-certificates",
    `${START}.test.ts`,
    'assert.deepEqual(first.args.slice(0, 3), [\n          "--require",',
    'assert.deepEqual(first.args.slice(0, 4), [\n          "--use-system-ca",\n          "--require",',
  ),
];
