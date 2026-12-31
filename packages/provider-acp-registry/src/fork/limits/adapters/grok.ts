// What is left of a Grok subscription, asked of xAI's own agent. ACP has no word for limits, so
// this is xAI's extension; an agent that does not say it is Grok is never asked.
import { officialAcpRegistryIconUrlForAgentId } from "@t3tools/contracts/acpRegistry";
import type { ServerProviderUsageLimits } from "@t3tools/contracts/providerUsageLimits";
import type { AcpSessionRuntime } from "@t3tools/provider-acp/server/AcpSessionRuntime";
import {
  clampPercent,
  makeUnavailableUsageLimits,
  makeUsageLimits,
} from "@t3tools/provider-core/server/usageLimits";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const Billing = Schema.Struct({
  config: Schema.Struct({
    creditUsagePercent: Schema.Finite,
    currentPeriod: Schema.Struct({ type: Schema.String, end: Schema.String }),
  }),
});
const decodeBilling = Schema.decodeUnknownOption(Billing);

const PERIODS: Readonly<Record<string, { kind: "weekly" | "monthly"; label: string }>> = {
  USAGE_PERIOD_TYPE_WEEKLY: { kind: "weekly", label: "Weekly" },
  USAGE_PERIOD_TYPE_MONTHLY: { kind: "monthly", label: "Monthly" },
};

export interface GrokDetails {
  readonly iconUrl?: string;
  readonly usageLimits: ServerProviderUsageLimits;
}

/** An answer that cannot be read is a failed check, which keeps the last good reading in view. */
export function grokLimits(answer: unknown, checkedAt: string): ServerProviderUsageLimits {
  const billing = Option.getOrUndefined(decodeBilling(answer))?.config;
  const period = billing && PERIODS[billing.currentPeriod.type];
  const end = billing && Option.getOrUndefined(DateTime.make(billing.currentPeriod.end));
  if (!billing || !period || !end)
    return makeUnavailableUsageLimits({ checkedAt, reason: "probeFailed" });
  return makeUsageLimits({
    checkedAt,
    windows: [
      {
        id: period.kind,
        ...period,
        usedPercent: clampPercent(billing.creditUsagePercent),
        resetsAt: DateTime.formatIso(end),
      },
    ],
  });
}

/** For the check that starts the agent anyway. Undefined for every agent but Grok. */
export const grokDetails = Effect.fn("GrokLimits.read")(function* (
  runtime: Pick<AcpSessionRuntime["Service"], "request">,
  initialized: { readonly _meta?: { readonly [key: string]: unknown } | null },
) {
  if (initialized._meta?.grokShell !== true) return undefined;
  const answer = yield* runtime
    .request("_x.ai/billing", {})
    .pipe(Effect.timeout("5 seconds"), Effect.option);
  const checkedAt = DateTime.formatIso(yield* DateTime.now);
  const iconUrl = officialAcpRegistryIconUrlForAgentId("grok-build");
  const details: GrokDetails = {
    ...(iconUrl ? { iconUrl } : {}),
    usageLimits: grokLimits(Option.getOrUndefined(answer), checkedAt),
  };
  return details;
});
