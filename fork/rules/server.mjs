// Where the server itself calls into ours: `apps/server/src/fork/compose.ts`.
import { anchored } from "./identity-edits.mjs";

const SERVER = "apps/server/src/server.ts";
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
];
