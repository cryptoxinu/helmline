// What is left on each account. The sidebar on the Mac and the Accounts tab on the phone say the same.
import { clockTime } from "./threads.ts";

export interface AccountWindow {
  readonly label: string;
  readonly kind: "session" | "weekly" | "other";
  readonly usedPercent: number;
  /** Epoch milliseconds; null when the provider does not say. */
  readonly resetsAt: number | null;
}

export interface LimitedAccount {
  readonly key: string;
  readonly driver: string;
  readonly name: string;
  /** The agent's own mark, when its kind does not tell. */
  readonly iconUrl?: string | null;
  readonly windows: ReadonlyArray<AccountWindow>;
}

export interface AccountRow {
  readonly key: string;
  readonly driver: string;
  readonly name: string;
  readonly iconUrl?: string | null;
  readonly leftPercent: number;
  readonly state: "usedUp" | "low" | "fine";
  /** The limit that leaves the least, which is the one to watch. */
  readonly tightest: AccountWindow;
  /** When the account can work again; only for one that is used up. */
  readonly backAt: number | null;
}

const LOW_PERCENT = 15;

const left = ({ usedPercent, resetsAt }: AccountWindow, now: number) => {
  if (resetsAt !== null && resetsAt <= now) return 100;
  // The last bit still works, so it is not rounded down to "used up".
  return usedPercent >= 100 ? 0 : Math.max(1, Math.round(100 - usedPercent));
};

/** An account is back once every limit that blocks it has refilled. */
function backAt(windows: ReadonlyArray<AccountWindow>, now: number): number | null {
  const times = windows.filter((window) => left(window, now) === 0).map(({ resetsAt }) => resetsAt);
  return times.includes(null) ? null : Math.max(...times.map(Number));
}

/** One row per account that reports limits, in the order given. */
export function accountRows(
  accounts: ReadonlyArray<LimitedAccount>,
  now: number,
): ReadonlyArray<AccountRow> {
  return accounts.flatMap(({ windows, ...account }) => {
    const [tightest] = [...windows].sort((a, b) => left(a, now) - left(b, now));
    if (!tightest) return [];
    const leftPercent = left(tightest, now);
    const state = leftPercent === 0 ? "usedUp" : leftPercent <= LOW_PERCENT ? "low" : "fine";
    return {
      ...account,
      leftPercent,
      state,
      tightest,
      backAt: state === "usedUp" ? backAt(windows, now) : null,
    };
  });
}

export interface Share {
  readonly leftPercent: number;
  readonly refillsAt: number | null;
}

export interface AccountCells extends AccountRow {
  /** The short limit, usually a few hours. */
  readonly session: Share | null;
  readonly week: Share | null;
  /** Limits of any other length, under their own names. */
  readonly others: ReadonlyArray<Share & { readonly label: string }>;
}

const share = (window: AccountWindow, now: number): Share => ({
  leftPercent: left(window, now),
  refillsAt: window.resetsAt !== null && window.resetsAt > now ? window.resetsAt : null,
});

/** The tightest limit of one kind, for the one cell it has. */
function cell(windows: ReadonlyArray<AccountWindow>, kind: AccountWindow["kind"], now: number) {
  const [tightest] = windows
    .filter((window) => window.kind === kind)
    .sort((a, b) => left(a, now) - left(b, now));
  return tightest ? share(tightest, now) : null;
}

/** What is left of each account's short limit and its week, in the order given. */
export function accountCells(
  accounts: ReadonlyArray<LimitedAccount>,
  now: number,
): ReadonlyArray<AccountCells> {
  const windowsOf = new Map(accounts.map(({ key, windows }) => [key, windows]));
  return accountRows(accounts, now).map((row) => {
    const windows = windowsOf.get(row.key) ?? [];
    const session = cell(windows, "session", now);
    return {
      ...row,
      // A used-up week stops the account, whatever its short limit has left.
      session:
        session && row.state === "usedUp" ? { leftPercent: 0, refillsAt: row.backAt } : session,
      week: cell(windows, "weekly", now),
      others: windows
        .filter(({ kind }) => kind === "other")
        .map((window) => ({ label: window.label, ...share(window, now) })),
    };
  });
}

/** The table of accounts: those with room first, used-up ones last. */
export const accountTable = (accounts: ReadonlyArray<LimitedAccount>, now: number) =>
  [...accountCells(accounts, now)].sort(
    (a, b) => Number(a.state === "usedUp") - Number(b.state === "usedUp"),
  );

/** Little enough is left to point it out. */
export const isLow = ({ leftPercent }: Share) => leftPercent <= LOW_PERCENT;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "35 min", "4 h", "2 days": short enough for a narrow sidebar. */
export function until(time: number, now: number): string {
  const rest = Math.max(MINUTE, time - now);
  if (rest < HOUR) return `${Math.ceil(rest / MINUTE)} min`;
  if (rest < DAY) return `${Math.round(rest / HOUR)} h`;
  const days = Math.round(rest / DAY);
  return days === 1 ? "1 day" : `${days} days`;
}

/** Every account that could take the thread is at its limit. */
export interface LimitNotice {
  /** The company, or the one account that ran out while others still have room. */
  readonly company: string;
  readonly accounts: number;
  /** When the first of them refills; null when none says. */
  readonly firstBackAt: number | null;
  /** What has room: a model of another company, or another account by its name. */
  readonly next: string | null;
}

/** The same words on the Mac and the phone. */
export function noticeWords(notice: LimitNotice, now: number) {
  const { company, accounts, firstBackAt, next } = notice;
  const isOne = accounts === 1;
  const when = firstBackAt === null ? null : clockTime(firstBackAt, now);
  return {
    title: isOne
      ? `${company} is at its limit`
      : `All ${accounts} ${company} accounts are at their limit`,
    detail:
      when === null
        ? "It did not say when it resets"
        : isOne
          ? `Resets ${when}`
          : `The first one resets ${when}`,
    action: next === null ? null : `Continue with ${next}`,
  };
}

/** The switch for it, wherever it stands. */
export const COMPANY_SWITCH = {
  title: "Go on with another company's model",
  detail:
    "When all your accounts of one company are at their limit. Off, the thread waits and offers it.",
};
