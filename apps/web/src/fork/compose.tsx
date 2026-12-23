// Everything we add to the web app, by the place it shows up. Take a line out and that feature is
// gone; upstream's files only name the place.
import { SwitchingSettings } from "./autopilot/SwitchingSettings";
import { LimitsStrip } from "./limits/LimitsStrip";

/** Above the icons at the bottom of the sidebar. */
export function SidebarFooterExtras() {
  return <LimitsStrip />;
}

/** At the top of Settings, Threads, Usage limits. */
export function UsageLimitSettingsExtras() {
  return <SwitchingSettings />;
}
