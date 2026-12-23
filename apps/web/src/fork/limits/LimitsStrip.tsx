// The accounts and what is left on each, always in view at the bottom of the sidebar.
import { useLimitedAccounts, useMinute } from "../adapters/accounts";
import { useOpenUsage } from "../adapters/navigation";
import { Hint } from "../kit/Hint";
import { ProviderIcon } from "../kit/ProviderIcon";
import { type AccountRow, accountRows, type LimitedAccount, until } from "./contract";

const MOST_ROWS = 5;

function describe(row: AccountRow, now: number): string {
  if (row.state === "usedUp")
    return row.backAt === null ? "Used up" : `Back in ${until(row.backAt, now)}`;
  return `${row.leftPercent}% left`;
}

function Account({ row, now }: { readonly row: AccountRow; readonly now: number }) {
  const { tightest } = row;
  const refill = tightest.resetsAt === null ? "" : `, refills in ${until(tightest.resetsAt, now)}`;
  const isUsedUp = row.state === "usedUp";
  return (
    <Hint text={`${tightest.label}${refill}`}>
      <span className="flex h-6 items-center gap-2">
        <ProviderIcon driver={row.driver} name={row.name} />
        <span className="min-w-0 flex-1 truncate">{row.name}</span>
        <span
          aria-hidden
          className="h-1 w-10 shrink-0 overflow-hidden rounded-full bg-foreground/10"
        >
          <span
            className="block h-full rounded-full bg-foreground/50"
            style={{ width: `${row.leftPercent}%` }}
          />
        </span>
        <span
          className={`w-20 shrink-0 text-right tabular-nums ${isUsedUp ? "text-destructive-foreground" : row.state === "low" ? "text-foreground" : ""}`}
        >
          {describe(row, now)}
        </span>
      </span>
    </Hint>
  );
}

export function LimitsStrip() {
  return <AccountList accounts={useLimitedAccounts()} now={useMinute()} onOpen={useOpenUsage()} />;
}

export function AccountList(props: {
  readonly accounts: ReadonlyArray<LimitedAccount>;
  readonly now: number;
  readonly onOpen: () => void;
}) {
  const { accounts, now, onOpen } = props;
  const rows = accountRows(accounts, now);
  if (rows.length === 0) return null;
  const more = rows.length - MOST_ROWS;
  return (
    <button
      type="button"
      aria-label="Account limits. Open usage"
      onClick={onOpen}
      className="flex w-full flex-col rounded-md px-2 py-1 text-left text-xs text-muted-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {rows.slice(0, MOST_ROWS).map((row) => (
        <Account key={row.key} row={row} now={now} />
      ))}
      {more > 0 ? <span className="h-6 content-center ps-6">{`${more} more`}</span> : null}
    </button>
  );
}
