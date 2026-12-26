// Everything we add to the phone app, by the place it shows up. Upstream's files only name the place.

import type { ReactNode } from "react";
import { AccountsScreen as Accounts } from "./accounts/AccountsScreen";
import type { HomeProps } from "./adapters/threads";
import { SwitchingSettings } from "./autopilot/SwitchingSettings";
import { HomeScreen as Home } from "./home/HomeScreen";
import { InternetSection } from "./internet/InternetSection";
import { AskForNotifications } from "./notifications/AskForNotifications";

/** The first tab: threads by what they need, in place of upstream's list. */
export function HomeScreen(home: HomeProps) {
  return <Home home={home} notice={<AskForNotifications />} />;
}

/** The usage tab: what is left on each account and what happens at a limit. */
export function AccountsScreen(props: { readonly headerTrailing?: ReactNode }) {
  return (
    <Accounts {...props}>
      <SwitchingSettings />
    </Accounts>
  );
}

/** Settings, Notifications: when to be told, and which Macs can. */
export { NotificationsScreen } from "./notifications/NotificationsScreen";

/** Settings, Environments, below the list of Macs. */
export function EnvironmentsExtras() {
  return <InternetSection />;
}

/** The message box: Plan after the attachment button, and the bar of a ready plan on top. */
export { PlanButton as ComposerLeadingExtras } from "./plan/PlanButton";
export { PlanBar as ComposerTopExtras } from "./plan/PlanBar";
export { useComposerHint } from "./adapters/plan";

/** Below a plan in the conversation. */
export { PlanFootnote as PlanCardExtras } from "./plan/PlanFootnote";

/** An answer that the agent offers with its question. */
export { OptionLabel } from "./kit/OptionLabel";
