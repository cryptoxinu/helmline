// The accounts and what is left on each, always in view at the bottom of the sidebar.
import { useLimitedAccounts, useMinute } from "../adapters/accounts";
import { useOpenUsage } from "../adapters/navigation";
import { Hint } from "../kit/Hint";
import { ProviderIcon } from "../kit/ProviderIcon";
import {
  type AccountCells,
  accountCells,
  isLow,
  type LimitedAccount,
  type Share,
  until,
} from "@t3tools/fork-core/limits";

const CELL = "w-9 shrink-0 text-right tabular-nums";

function Cell({ share }: { readonly share: Share | null }) {
  if (share === null) return <span className={`${CELL} opacity-50`}>–</span>;
  return (
    <span className={`${CELL} ${isLow(share) ? "font-medium text-foreground" : ""}`}>
      {share.leftPercent}%
    </span>
  );
}

function Left({ account, now }: { readonly account: AccountCells; readonly now: number }) {
  const { state, backAt, session, week, leftPercent } = account;
  if (state === "usedUp")
    return (
      <span className="shrink-0 text-destructive-foreground tabular-nums">
        {backAt === null ? "Used up" : `Back in ${until(backAt, now)}`}
      </span>
    );
  // A limit of another length, such as a month, belongs under neither heading.
  if (session === null && week === null)
    return <span className="shrink-0 tabular-nums">{leftPercent}% left</span>;
  return (
    <>
      <Cell share={session} />
      <Cell share={week} />
    </>
  );
}

function refills({ session, week, others }: AccountCells, now: number): string {
  const limits = [
    { label: "5 hours", share: session },
    { label: "Week", share: week },
    ...others.map((share) => ({ label: share.label, share })),
  ];
  return limits
    .flatMap(({ label, share }) =>
      share?.refillsAt == null ? [] : `${label}: refills in ${until(share.refillsAt, now)}`,
    )
    .join(" · ");
}

function Account({ account, now }: { readonly account: AccountCells; readonly now: number }) {
  const { driver, name, iconUrl } = account;
  return (
    <Hint text={refills(account, now) || name}>
      <span className="flex h-6 items-center gap-2">
        <ProviderIcon driver={driver} name={name} iconUrl={iconUrl} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <Left account={account} now={now} />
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
  const rows = accountCells(accounts, now);
  if (rows.length === 0) return null;
  return (
    <div className="max-h-48 overflow-y-auto">
      <button
        type="button"
        aria-label="Account limits. Open usage"
        onClick={onOpen}
        className="flex w-full flex-col rounded-md px-2 py-1 text-left text-xs text-muted-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex h-5 items-center gap-2 text-2xs opacity-70">
          <span className="flex-1">Left</span>
          <span className={CELL}>5 h</span>
          <span className={CELL}>Week</span>
        </span>
        {rows.map((account) => (
          <Account key={account.key} account={account} now={now} />
        ))}
      </button>
    </div>
  );
}
