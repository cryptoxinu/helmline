// The way of Grok's limits into the provider's snapshot. Upstream reads an agent's details after
// the snapshot is out, and drops limits that arrive that way, so they are told on their own.
import type { ServerProvider } from "@t3tools/contracts/server";
import type { ManagedServerProvider } from "@t3tools/provider-core/server/snapshot";
import * as Effect from "effect/Effect";

type Told = Pick<ManagedServerProvider, "applyUsageLimits">;

/** Tells the app what a check of the agent read. A failed reading leaves the last good one. */
export const teller =
  (told: () => Told) =>
  ({ usageLimits }: ServerProvider): Effect.Effect<void> =>
    Effect.suspend(() => {
      if (!usageLimits?.windows.length) return Effect.void;
      const { checkedAt, windows } = usageLimits;
      return told().applyUsageLimits({ checkedAt, windows, complete: true });
    });

/** A check that did not ask the agent keeps what the last one read, until the sign-in changes. */
export const keep = (
  checked: ServerProvider,
  { entry }: { readonly entry: { readonly provider: ServerProvider } | null },
): ServerProvider =>
  entry?.provider.usageLimits ? { ...checked, usageLimits: entry.provider.usageLimits } : checked;
