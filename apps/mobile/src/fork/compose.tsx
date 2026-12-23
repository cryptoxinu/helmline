// Everything we add to the phone app, by the place it shows up. Take a line out and that feature is
// gone; upstream's files only name the place.
import { SwitchingSettings, type SwitchingSettingsProps } from "./autopilot/SwitchingSettings";

/** At the top of Settings, Threads, Usage limits. */
export function UsageLimitSettingsExtras(props: SwitchingSettingsProps) {
  return <SwitchingSettings {...props} />;
}
