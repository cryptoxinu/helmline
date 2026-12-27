import { anchored } from "./identity-edits.mjs";

const root = "apps/server/src/orchestration-v2/";
const launches = root + "DelegateLaunches.ts";
const runtime = root + "runtimeLayer.ts";

export const edits = [
  // A helper's wait for its account ends; see `apps/server/src/fork/starts`.
  anchored(
    "start-hold-import",
    launches,
    'import type { EffectOutboxError } from "./EffectOutbox.ts";\n',
    `import type { EffectOutboxError } from "./EffectOutbox.ts";
import { endLongHold } from "../fork/starts/adapters/holds.ts";\n`,
  ),
  anchored(
    "start-hold",
    launches,
    "      const { launches, pending } = account;\n",
    `      const { launches, pending } = account;
      const lookAt = endLongHold(
        account,
        now,
        ({ model }) => quotaDeadline(account.quota) > now || Boolean(modelBlocked(account, model)),
      );
      if (lookAt > now) deadline = Math.min(deadline, lookAt);
      else account.pressure = transition(account.pressure, now, { type: "probe" });\n`,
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
    "  EffectOutbox.layerPruneWorker.pipe(",
    `  ForkServer.layerStarts.pipe(Layer.provide(Layer.merge(layerCore, EffectOutbox.layer))),
  EffectOutbox.layerPruneWorker.pipe(`,
  ),
];
