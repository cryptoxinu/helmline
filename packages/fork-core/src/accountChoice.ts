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
const RESERVE_PERCENT = 5;

/** How long an account is left alone after a limit that names no refill time. */
const UNKNOWN_REFILL_MS = 60 * 60 * 1000;

/** Accounts that stopped a thread, whatever their last reading says, by account and model. */
export type Emptied = ReadonlyMap<string, number>;

export const emptiedKey = (account: string, model: string) => `${account} ${model}`;

export const emptyUntil = (resetsAt: number | null, now: number) =>
  resetsAt ?? now + UNKNOWN_REFILL_MS;

/** A limit stopped a thread, so the account is used up until then even if its reading is older. */
export const asEmptied = (account: Account, emptied: Emptied, now: number): Account => {
  const resetsAt = emptied.get(emptiedKey(account.id, account.model)) ?? 0;
  if (resetsAt <= now) return account;
  return { ...account, windows: [...account.windows, { usedPercent: 100, resetsAt, minutes: 0 }] };
};

/** What one thread that arrives may use before the account's next reading shows it. */
const HOLD_PERCENT = 5;

/** After this long, a reading shows what an arrived thread really uses. */
export const HOLD_MS = 10 * 60 * 1000;

/** The account with room set aside for the threads that moved there since its last reading. */
export const withHolds = (account: Account, arrived: number): Account => ({
  ...account,
  windows: account.windows.map((window) => ({
    ...window,
    usedPercent: window.usedPercent + arrived * HOLD_PERCENT,
  })),
});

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
  const [longest] = account.windows
    .filter((window) => window.resetsAt !== null && window.resetsAt > now)
    .sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0));
  return longest?.resetsAt ?? Number.POSITIVE_INFINITY;
}

export const hasRoom = (account: Account, now: number) =>
  leftPercent(account, now) > RESERVE_PERCENT;

/** Soonest refill first, then the most left. Two that never refill give NaN, which is a tie. */
const useFirst = (now: number) => (a: Account, b: Account) =>
  longestRefill(a, now) - longestRefill(b, now) || leftPercent(b, now) - leftPercent(a, now);

/** When every limit that is used up has refilled; one that names no time counts as never. */
export const backAt = (account: Account, now: number): number =>
  Math.max(
    now,
    ...account.windows
      .filter((window) => isOpen(window, now) && 100 - window.usedPercent <= RESERVE_PERCENT)
      .map(({ resetsAt }) => resetsAt ?? Number.POSITIVE_INFINITY),
  );

/**
 * The account that stands in for "Auto", from the accounts of one vendor that offer the model.
 *
 * A thread stays where it is while that account has room, because moving makes the new one read the
 * whole conversation again. Otherwise the account that refills soonest and has room; with no room
 * anywhere, the one that is back first. One that reports no limits comes last: it may cost money.
 */
export function standIn(input: {
  /** The account the thread is on; null for a new thread. */
  readonly current: string | null;
  /** Whether the agent is working: a message to it now has to reach the account it runs on. */
  readonly isWorking: boolean;
  readonly accounts: ReadonlyArray<Account>;
  readonly emptied: Emptied;
  readonly now: number;
}): Account | null {
  const { current, isWorking, emptied, now } = input;
  const ready = input.accounts
    .filter((account) => account.ready)
    .map((account) => asEmptied(account, emptied, now));
  const metered = ready.filter(({ windows }) => windows.length > 0);
  const roomy = metered.filter((account) => hasRoom(account, now)).sort(useFirst(now));
  const back = [...metered].sort((a, b) => backAt(a, now) - backAt(b, now) || 0);
  const own = ready.find(({ id }) => id === current);
  if (own && (isWorking || roomy.includes(own))) return own;
  // An account without limits that the thread is on already goes before waiting for a refill.
  const paid = own?.windows.length === 0 ? own : null;
  return roomy[0] ?? paid ?? back[0] ?? ready[0] ?? null;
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
    .filter((account) => hasRoom(asEmptied(account, emptied, now), now))
    .sort((a, b) => Number(isSame(b)) - Number(isSame(a)) || useFirst(now)(a, b));
  return best ?? null;
}
