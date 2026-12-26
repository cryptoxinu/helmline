import { accountTable, type AccountCells, type Share } from "@t3tools/fork-core/limits";
import { clockTime } from "@t3tools/fork-core/threads";
import { Fragment, type ReactNode } from "react";
import { View } from "react-native";

import { useAccounts, useOpenCosts } from "../adapters/accounts";
import { AccountIcon } from "../kit/AccountIcon";
import { Card, CardLine, Text } from "../kit/Card";
import { LinkRow } from "../kit/LinkRow";
import { useHasLargeText } from "../kit/largeText";
import { ListScreen } from "../kit/ListScreen";
import { TabPage } from "../kit/TabPage";

const toneOf = ({ leftPercent }: Share) =>
  leftPercent === 0 ? "text-danger-foreground" : "text-foreground";

function Cell(props: { readonly share: Share | null; readonly now: number }) {
  const { share, now } = props;
  const tone = share === null ? "text-foreground-muted" : toneOf(share);
  return (
    <View className="w-24 items-end">
      <Text className={`text-base font-t3-semibold tabular-nums ${tone}`}>
        {share === null ? "–" : `${share.leftPercent}%`}
      </Text>
      <Text className="text-2xs text-foreground-muted" numberOfLines={1}>
        {share?.refillsAt == null ? "" : clockTime(share.refillsAt, now)}
      </Text>
    </View>
  );
}

/** The same cell as a line of its own, for large text. */
function CellLine(props: {
  readonly label: string;
  readonly share: Share | null;
  readonly now: number;
}) {
  const { label, share, now } = props;
  if (share === null) return null;
  return (
    <View className="pt-1">
      <Text className={`text-sm font-t3-semibold ${toneOf(share)}`}>
        {`${share.leftPercent}% left ${label}`}
      </Text>
      {share.refillsAt === null ? null : (
        <Text className="text-xs text-foreground-muted">
          {`Refills ${clockTime(share.refillsAt, now)}`}
        </Text>
      )}
    </View>
  );
}

function inWords(account: AccountCells, now: number): string {
  if (account.state === "usedUp")
    return account.backAt === null ? "Used up" : `Out until ${clockTime(account.backAt, now)}`;
  const [other] = account.others;
  if (other !== undefined) return `${other.label}: ${other.leftPercent}% left`;
  return account.state === "low" ? "Almost used up" : "Has room";
}

function AccountRow(props: { readonly account: AccountCells; readonly now: number }) {
  const { account, now } = props;
  const words = inWords(account, now);
  const isLarge = useHasLargeText();
  const cells = [
    account.session === null ? null : `${account.session.leftPercent}% left now`,
    account.week === null ? null : `${account.week.leftPercent}% left this week`,
  ].filter((part) => part !== null);
  return (
    <View
      accessible
      accessibilityLabel={[account.name, account.part, words, ...cells].filter(Boolean).join(", ")}
      className={`flex-row gap-3 px-4 py-3 ${isLarge ? "items-start" : "items-center"}`}
    >
      <AccountIcon driver={account.driver} />
      <View className="flex-1">
        <Text className="text-base font-t3-semibold" numberOfLines={1}>
          {account.name}
        </Text>
        {account.part == null ? null : (
          <Text className="text-xs" numberOfLines={1}>
            {account.part}
          </Text>
        )}
        <Text
          className={`text-xs ${account.state === "usedUp" ? "text-danger-foreground" : "text-foreground-muted"}`}
          numberOfLines={isLarge ? 3 : 1}
        >
          {words}
        </Text>
        {isLarge ? (
          <>
            <CellLine label="now" share={account.session} now={now} />
            <CellLine label="this week" share={account.week} now={now} />
          </>
        ) : null}
      </View>
      {isLarge ? null : (
        <>
          <Cell share={account.session} now={now} />
          <Cell share={account.week} now={now} />
        </>
      )}
    </View>
  );
}

function Note(props: { readonly children: ReactNode }) {
  return <Text className="px-4 pb-4 pt-2 text-xs text-foreground-muted">{props.children}</Text>;
}

function TableHead() {
  return (
    <View className="flex-row px-4 pt-3" importantForAccessibility="no-hide-descendants">
      <Text className="flex-1 text-xs text-foreground-muted">What is left</Text>
      <Text className="w-24 text-right text-xs text-foreground-muted">Now</Text>
      <Text className="w-24 text-right text-xs text-foreground-muted">This week</Text>
    </View>
  );
}

/** @param children what another feature has to say under the accounts */
export function AccountsScreen(props: {
  readonly headerTrailing?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <TabPage title="Accounts" trailing={props.headerTrailing}>
      <Accounts>{props.children}</Accounts>
    </TabPage>
  );
}

function Accounts(props: { readonly children: ReactNode }) {
  const { accounts, now, refreshing, refresh } = useAccounts();
  const openCosts = useOpenCosts();
  const isLarge = useHasLargeText();
  const table = accountTable(accounts, now);
  return (
    <ListScreen refreshing={refreshing} onRefresh={refresh}>
      {table.length === 0 ? (
        <Note>No account has reported its limits yet. Pull down to ask again.</Note>
      ) : (
        <>
          <Card>
            {isLarge ? null : <TableHead />}
            {table.map((account, index) => (
              <Fragment key={account.key}>
                {index === 0 ? null : <CardLine />}
                <AccountRow account={account} now={now} />
              </Fragment>
            ))}
          </Card>
          {isLarge ? (
            <View className="h-6" />
          ) : (
            <Note>The time under a number is when it refills.</Note>
          )}
        </>
      )}
      {props.children}
      <View className="h-6" />
      <Card>
        <LinkRow label="Costs and tokens" onPress={openCosts} />
      </Card>
    </ListScreen>
  );
}
