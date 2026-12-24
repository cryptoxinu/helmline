import {
  doorInWords,
  DURATIONS,
  type InternetAccess,
  isWanted,
  lengthOf,
  USUAL_MS,
} from "@t3tools/fork-core/internet";
import { useMinute } from "../adapters/accounts";
import { accessOf, type InternetSettings, useSetInternet } from "../adapters/internet";
import type { EnvironmentId } from "../adapters/furtherAccounts";
import { ChoiceMenu } from "../kit/ChoiceMenu";
import { SettingsRow, Switch } from "../kit/settings";

const TITLE = "Phone access without Tailscale";

export function InternetRow(props: {
  readonly access: InternetAccess;
  readonly now: number;
  /** How long from now, in milliseconds; null shuts it. */
  readonly onChange: (length: number | null) => void;
}) {
  const { access, now, onChange } = props;
  const wanted = isWanted(access, now);
  const isStuck = wanted && access.state !== "open" && access.state !== "closed";
  return (
    <SettingsRow
      title={TITLE}
      description="Lets your phone reach this Mac from anywhere, through Tailscale Funnel. Only phones you already paired can get in. When it turns off, the phone needs the Tailscale app."
      status={
        <span className={isStuck ? "block text-destructive-foreground" : "block"}>
          {doorInWords(access, now)}
        </span>
      }
      control={
        <div className="flex items-center gap-3">
          {wanted ? (
            <ChoiceMenu
              label="Change time"
              choices={DURATIONS}
              onChoose={(chosen) => onChange(lengthOf(chosen))}
            />
          ) : null}
          <Switch
            checked={wanted}
            aria-label={TITLE}
            onCheckedChange={(on) => onChange(on ? USUAL_MS : null)}
          />
        </div>
      }
    />
  );
}

export function InternetSwitch(props: {
  readonly environmentId: EnvironmentId;
  readonly settings: InternetSettings;
}) {
  const now = useMinute();
  const onChange = useSetInternet(props.environmentId);
  return <InternetRow access={accessOf(props.settings)} now={now} onChange={onChange} />;
}
