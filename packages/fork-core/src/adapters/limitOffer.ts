// What a thread says when its account is at the limit and it does not move by itself, and where it could go on.
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerConfig } from "@t3tools/contracts/server";

import { backAt, chooseAccount, hasRoom } from "../accountChoice.ts";
import type { LimitNotice } from "../limits.ts";
import { modelName } from "../models.ts";
import { selectionOn, toAccounts } from "./accountChoice.ts";
import { time } from "./threads.ts";

export interface LimitOffer extends LimitNotice {
  /** The run to continue, and where; null when nothing has room. */
  readonly move: {
    readonly runId: NonNullable<EnvironmentThreadShell["latestRun"]>["runId"];
    readonly selection: ModelSelection;
  } | null;
}

/** Whether the thread waits for a limit and a person could send it on. */
const isStopped = (thread: EnvironmentThreadShell, now: number): boolean =>
  thread.runtime?.status === "failed" &&
  thread.runtime.lastErrorClass === "usage_limit" &&
  thread.settledOverride !== "settled" &&
  thread.archivedAt === null &&
  thread.source.pendingRuntimeRequest === null &&
  (time(thread.runtime.usageLimitResetAt) ?? Number.POSITIVE_INFINITY) > now;

/** Null while the thread runs, or moves by itself within the next minute. */
export function limitOffer(input: {
  readonly thread: EnvironmentThreadShell | null;
  readonly config: ServerConfig | null | undefined;
  readonly now: number;
}): LimitOffer | null {
  const { thread, config, now } = input;
  const runId = thread?.latestRun?.runId;
  if (!thread || !config || !runId || !isStopped(thread, now)) return null;
  const { settings } = config;
  const providers = config.providers.filter(
    ({ showInteractionModeToggle }) =>
      thread.interactionMode !== "plan" || showInteractionModeToggle !== false,
  );
  const { modelSelection, projectId } = thread;
  const accounts = toAccounts({ providers, settings, projectId, thread: modelSelection });
  const current = accounts.find(({ id }) => id === modelSelection.instanceId);
  const own = providers.find(({ instanceId }) => instanceId === current?.id);
  if (current === undefined || own === undefined) return null;
  const choose = (sameVendor: boolean, otherVendors: boolean) =>
    chooseAccount({
      current: current.id,
      accounts,
      preferences: { sameVendor, otherVendors },
      emptied: new Map(),
      now,
    });
  // The same choice as the server's: then the thread goes on by itself.
  if (choose(settings.switchAccountsAtLimit, settings.switchProvidersAtLimit)) return null;
  const next = choose(true, true);
  const others = accounts.filter(
    ({ id, vendor, ready, windows }) =>
      id !== current.id && vendor === current.vendor && ready && windows.length > 0,
  );
  // One that has room but cannot take the thread by itself: then only this account ran out.
  const isAlone = others.some((account) => hasRoom(account, now));
  const provider = providers.find(({ instanceId }) => instanceId === next?.id);
  const selection =
    provider && selectionOn(provider, modelSelection, settings.fallbackModelSelection);
  const model = provider?.models.find(({ slug }) => slug === selection?.model);
  // Another account keeps the model, so its own name says what changes.
  const nameOfNext =
    next?.vendor === current.vendor
      ? next.label
      : modelName(model?.shortName ?? model?.name ?? selection?.model ?? "");
  // The reading of the account that stopped can be older than its stop, which names the time.
  const stoppedUntil = time(thread.runtime?.usageLimitResetAt) ?? Number.POSITIVE_INFINITY;
  const back = isAlone ? [] : others.map((account) => backAt(account, now));
  const first = Math.min(stoppedUntil, ...back);
  return {
    company: isAlone ? current.label : (PROVIDER_DISPLAY_NAMES[own.driver] ?? current.label),
    accounts: isAlone ? 1 : others.length + 1,
    firstBackAt: Number.isFinite(first) ? first : null,
    next: selection ? nameOfNext : null,
    move: selection ? { runId, selection } : null,
  };
}
