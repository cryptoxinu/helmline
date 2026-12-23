// What the strip of accounts says. Pure, so that the phone can say exactly the same.

export interface AccountWindow {
  readonly label: string;
  readonly usedPercent: number;
  /** Epoch milliseconds; null when the provider does not say. */
  readonly resetsAt: number | null;
}

export interface LimitedAccount {
  readonly key: string;
  readonly driver: string;
  readonly name: string;
  readonly windows: ReadonlyArray<AccountWindow>;
}

export interface AccountRow {
  readonly key: string;
  readonly driver: string;
  readonly name: string;
  readonly leftPercent: number;
  readonly state: "usedUp" | "low" | "fine";
  /** The limit that leaves the least, which is the one to watch. */
  readonly tightest: AccountWindow;
  /** When the account can work again; only for one that is used up. */
  readonly backAt: number | null;
}

const LOW_PERCENT = 15;

const left = (window: AccountWindow, now: number) =>
  window.resetsAt !== null && window.resetsAt <= now
    ? 100
    : Math.max(0, Math.round(100 - window.usedPercent));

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
    const [tightest] = windows.toSorted((a, b) => left(a, now) - left(b, now));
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
