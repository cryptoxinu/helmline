// Which account takes over when one runs out. Pure: every fact comes in, one decision comes out.

/** One limit that applies to the model the thread would run. */
export interface LimitWindow {
  readonly usedPercent: number;
  /** When it refills, in epoch milliseconds; null when the provider does not say. */
  readonly resetsAt: number | null;
  readonly minutes: number | null;
}

export interface Account {
  readonly id: string;
  readonly label: string;
  /** Accounts of one vendor run the same models and can share a conversation. */
  readonly vendor: string;
  readonly model: string;
  /** Signed in, installed, turned on and allowed for the project. */
  readonly ready: boolean;
  /** Whether a thread may arrive from another account of the same vendor. */
  readonly takesFromSameVendor: boolean;
  /** Empty when the account does not report limits, such as one that is paid per use. */
  readonly windows: ReadonlyArray<LimitWindow>;
}

export interface Preferences {
  readonly sameVendor: boolean;
  readonly otherVendors: boolean;
}

/** An account this close to empty would only stop the thread again. */
export const RESERVE_PERCENT = 5;

/** How long an account is left alone after a limit that names no refill time. */
const UNKNOWN_REFILL_MS = 60 * 60 * 1000;

/** Accounts that stopped a thread, whatever their last reading says, by account and model. */
export type Emptied = ReadonlyMap<string, number>;

export const emptiedKey = (account: string, model: string) => `${account} ${model}`;

export const emptyUntil = (resetsAt: number | null, now: number) =>
  resetsAt ?? now + UNKNOWN_REFILL_MS;

const isOpen = (window: LimitWindow, now: number) =>
  window.resetsAt === null || window.resetsAt > now;

/** What is left before the tightest limit, not counting windows that have refilled since. */
export function leftPercent(account: Account, now: number): number {
  const used = account.windows
    .filter((window) => isOpen(window, now))
    .map((window) => window.usedPercent);
  return 100 - Math.max(0, ...used);
}

/** When the longest window refills: what is left in it by then is lost. */
function longestRefill(account: Account, now: number): number {
  const longest = account.windows
    .filter((window) => window.resetsAt !== null && window.resetsAt > now)
    .toSorted((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0))[0];
  return longest?.resetsAt ?? Number.POSITIVE_INFINITY;
}

/**
 * The account that carries the thread on, or null to wait for the refill.
 *
 * Accounts of the same vendor come first, because the thread keeps its model. Among those, the one
 * whose longest window refills soonest, then the one with the most left. An account that reports no
 * limits is never chosen by itself: it may cost money for each use.
 */
export function chooseAccount(input: {
  readonly current: string;
  readonly accounts: ReadonlyArray<Account>;
  readonly preferences: Preferences;
  readonly emptied: Emptied;
  readonly now: number;
}): Account | null {
  const { accounts, preferences, emptied, now } = input;
  const current = accounts.find((account) => account.id === input.current);
  if (!current) return null;
  const isSame = (account: Account) => account.vendor === current.vendor;
  const allowed = (account: Account) =>
    isSame(account)
      ? preferences.sameVendor && account.takesFromSameVendor
      : preferences.otherVendors;
  const [best] = accounts
    .filter((account) => account.id !== current.id && account.ready && allowed(account))
    .filter((account) => account.windows.length > 0)
    .filter((account) => (emptied.get(emptiedKey(account.id, account.model)) ?? 0) <= now)
    .filter((account) => leftPercent(account, now) > RESERVE_PERCENT)
    .toSorted(
      (a, b) =>
        Number(isSame(b)) - Number(isSame(a)) ||
        // Two accounts that never refill give NaN, which counts as a tie.
        longestRefill(a, now) - longestRefill(b, now) ||
        leftPercent(b, now) - leftPercent(a, now),
    );
  return best ?? null;
}
