// Everything we add to the phone app, by the place it shows up. Upstream's files only name the place.

import type { ComponentProps, ReactNode } from "react";
import { AccountsScreen as Accounts } from "./accounts/AccountsScreen";
import { LimitBar } from "./autopilot/LimitBar";
import { SwitchingSettings } from "./autopilot/SwitchingSettings";
import { WaitBar } from "./connection/WaitBar";
import { Outside } from "./home/Outside";
import { InternetSection } from "./internet/InternetSection";
import { ThreadListFilters as Filters, ThreadUndoNotice as UndoNotice } from "./kit/ThreadList";
import { AskForNotifications } from "./notifications/AskForNotifications";
import { PlanBar } from "./plan/PlanBar";

/** The first tab is T3's list. What needs the person comes first in it, under a title. */
export { useThreadList } from "./adapters/useThreadList";
export { needsYouTitle } from "./home/NeedsYouTitle";

/** Above T3's threads, until the question is answered. */
export const ThreadListFilters = (props: ComponentProps<typeof Filters>) => (
  <>
    <Filters {...props} />
    <AskForNotifications />
  </>
);

/** T3 always draws this one on Home, also without threads. The widget and the card go with it. */
export const ThreadUndoNotice = (props: ComponentProps<typeof UndoNotice>) => (
  <>
    <Outside />
    <UndoNotice {...props} />
  </>
);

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

/** What Steer does, in words. */
export { steerInWords } from "./adapters/steerHint";

/** The message box: Plan after the attachment button; a limit and a ready plan on top. */
export { PlanButton as ComposerLeadingExtras } from "./plan/PlanButton";
export const ComposerTopExtras = (props: ComponentProps<typeof PlanBar>) => (
  <>
    <LimitBar {...props} />
    <WaitBar {...props} />
    <PlanBar {...props} />
  </>
);
