// The screens we add to the phone app. Apart from compose.tsx, so that a row in Settings does not
// load every screen.

import type { HomeProps } from "./adapters/threads";
import { HomeScreen as Home } from "./home/HomeScreen";
import { AskForNotifications } from "./notifications/AskForNotifications";

/** The first tab: threads by what they need, in place of upstream's list. */
export function HomeScreen(home: HomeProps) {
  return <Home home={home} notice={<AskForNotifications />} />;
}

/** The usage tab: what is left on each account. Costs are one page further. */
export { AccountsScreen } from "./accounts/AccountsScreen";

/** Settings, Notifications: when to be told, and which Macs can. */
export { NotificationsScreen } from "./notifications/NotificationsScreen";
