// The accounts and what is left on each, always in view at the bottom of the sidebar.
import { useLimitedAccounts, useMinute } from "../adapters/accounts";
import { useOpenUsage } from "../adapters/navigation";
import { Hint } from "../kit/Hint";
import { ProviderIcon } from "../kit/ProviderIcon";
import {
  type AccountRow,
  accountRows,
  type LimitedAccount,
  until,
} from "@t3tools/fork-core/limits";

function describe(row: AccountRow, now: number): string {
  if (row.state === "usedUp")
    return row.backAt === null ? "Used up" : `Back in ${until(row.backAt, now)}`;
  return `${row.leftPercent}% left`;
}

function Account({ row, now }: { readonly row: AccountRow; readonly now: number }) {
  const { tightest } = row;
  const refill = tightest.resetsAt === null ? "" : `, refills in ${until(tightest.resetsAt, now)}`;
  const isUsedUp = row.state === "usedUp";
  // The narrow strip has no room for both; the icon says whose models they are.
  const name = row.part ?? row.name;
  const whose = row.part == null ? "" : `${row.name}, `;
  return (
    <Hint text={`${whose}${tightest.label}${refill}`}>
      <span className="flex h-6 items-center gap-2">
        <ProviderIcon driver={row.driver} name={row.name} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {/* An empty bar says nothing that "Back in 2 days" does not, and the name needs the room. */}
        {isUsedUp ? null : (
          <span
            aria-hidden
            className="h-1 w-8 shrink-0 overflow-hidden rounded-full bg-foreground/10"
          >
            <span
              className="block h-full rounded-full bg-foreground/50"
              style={{ width: `${row.leftPercent}%` }}
            />
          </span>
        )}
        <span
          className={`min-w-13 shrink-0 text-right tabular-nums ${isUsedUp ? "text-destructive-foreground" : row.state === "low" ? "text-foreground" : ""}`}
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
  return (
    <div className="max-h-48 overflow-y-auto">
      <button
        type="button"
        aria-label="Account limits. Open usage"
        onClick={onOpen}
        className="flex w-full flex-col rounded-md px-2 py-1 text-left text-xs text-muted-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {rows.map((row) => (
          <Account key={row.key} row={row} now={now} />
        ))}
      </button>
    </div>
  );
}
