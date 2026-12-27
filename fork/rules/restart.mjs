import { anchored } from "./identity-edits.mjs";

const root = "apps/server/src/orchestration-v2/";
const start = root + "ProviderTurnStartService.ts";
const runtime = root + "runtimeLayer.ts";

export const edits = [
  // A helper's wait for its account ends; see `apps/server/src/fork/starts`.
  anchored(
    "start-wait-import",
    start,
    'import * as ServerConfig from "../config.ts";\n',
    `import * as ServerConfig from "../config.ts";
import { acquireInTime } from "../fork/starts/adapters/admission.ts";\n`,
  ),
  anchored(
    "start-wait",
    start,
    "              admission = yield* launches.acquire(\n",
    "              admission = yield* acquireInTime(\n                launches,\n",
  ),
  // So does every other start that never ends.
  anchored(
    "start-watch-service",
    runtime,
    "export const layerCore = Layer.mergeAll(\n",
    "export const layerCore = Layer.mergeAll(\n  layerProviderTurnStartServiceProvided,\n",
  ),
  anchored(
    "start-watch",
    runtime,
    "  UsageLimitRecoveryWorker.layer.pipe(\n",
    `  ForkServer.layerStarts.pipe(Layer.provide(Layer.merge(layerCore, EffectOutbox.layer))),
  UsageLimitRecoveryWorker.layer.pipe(\n`,
  ),
];
