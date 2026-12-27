// Everything we add to the web app, by the place it shows up. Take a line out and that feature is
// gone; upstream's files only name the place.

import { FindAccounts } from "./accounts/FindAccounts";
import type { EnvironmentId } from "./adapters/furtherAccounts";
import type { ComponentProps } from "react";
import { LimitBar } from "./autopilot/LimitBar";
import { CompanySwitch } from "./autopilot/CompanySwitch";
import { SwitchingSettings } from "./autopilot/SwitchingSettings";
import { InternetSwitch } from "./internet/InternetSwitch";
import { LimitsStrip } from "./limits/LimitsStrip";
import { ConnectPhone } from "./phone/ConnectPhone";
import { PlanBar } from "./plan/PlanBar";
import { PlanButton } from "./plan/PlanButton";
import { PlanFootnote } from "./plan/PlanFootnote";

/** Beside the model under the message box. */
export { PlanButton as ComposerControlExtras };

/** On top of the message box of a thread that has started. */
export const ComposerTopExtras = (props: ComponentProps<typeof PlanBar>) => (
  <>
    <LimitBar threadRef={props.threadRef} />
    <PlanBar {...props} />
  </>
);

/** What the empty message box says while Plan is on, and the mode of a thread not sent yet. */
export { draftMode, useComposerHint } from "./adapters/plan";

/** Below a plan in the conversation. */
export { PlanFootnote as PlanCardExtras };

/** On a thread in the sidebar. */
export { readyPlanBadge } from "./plan/readyBadge";

/** An answer that the agent offers with its question. */
export { OptionLabel } from "./kit/OptionLabel";

/** Above the icons at the bottom of the sidebar. */
export { LimitsStrip as SidebarFooterExtras };

/** The first thing in Settings, General. */
export { ConnectPhone as GeneralSettingsExtras };

/** On the Usage page, below what is left on each account. */
export { CompanySwitch as UsageLimitsExtras };

/** At the top of Settings, Threads, Usage limits. */
export { SwitchingSettings as UsageLimitSettingsExtras };

/** In Settings, Providers, below the list of accounts. */
export function ProviderSettingsExtras(props: {
  readonly environmentId: EnvironmentId;
  readonly readOnly: boolean;
}) {
  const { environmentId, readOnly } = props;
  return readOnly ? null : <FindAccounts key={environmentId} environmentId={environmentId} />;
}

/** In Settings, Sharing & access, among the ways to reach this Mac. */
export { InternetSwitch as ConnectionExtras };
