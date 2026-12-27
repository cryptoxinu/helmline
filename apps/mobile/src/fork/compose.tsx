// Everything we add to the phone app, by the place it shows up. Upstream's files only name the place.

import type { ComponentProps, ReactNode } from "react";
import { AccountsScreen as Accounts } from "./accounts/AccountsScreen";
import type { HomeProps } from "./adapters/threads";
import { LimitBar } from "./autopilot/LimitBar";
import { SwitchingSettings } from "./autopilot/SwitchingSettings";
import { HomeScreen as Home } from "./home/HomeScreen";
import { InternetSection } from "./internet/InternetSection";
import { AskForNotifications } from "./notifications/AskForNotifications";
import { PlanBar } from "./plan/PlanBar";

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
export { InternetSection as EnvironmentsExtras };

/** The message box: Plan after the attachment button; a limit and a ready plan on top. */
export { PlanButton as ComposerLeadingExtras } from "./plan/PlanButton";
export const ComposerTopExtras = (props: ComponentProps<typeof PlanBar>) => (
  <>
    <LimitBar {...props} />
    <PlanBar {...props} />
  </>
);
export { useComposerHint } from "./adapters/plan";

/** Below a plan in the conversation. */
export { PlanFootnote as PlanCardExtras } from "./plan/PlanFootnote";

/** An answer that the agent offers with its question. */
export { OptionLabel } from "./kit/OptionLabel";
