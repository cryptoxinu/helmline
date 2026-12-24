import { doorInWords, DURATIONS, isWanted, lengthOf, USUAL_MS } from "@t3tools/fork-core/internet";
import { View } from "react-native";

import { type InternetMac, useInternetMacs } from "../adapters/internet";
import { ChoiceRow } from "../kit/ChoiceRow";
import { SettingSection } from "../kit/SettingsPage";
import { SettingSwitch } from "../kit/SettingSwitch";

const WHILE_OFF =
  "Lets your phone reach this Mac from anywhere. Only phones you already paired can get in. Turn it on while you are still connected.";

const WHILE_ON =
  "Only phones you already paired can get in. When this turns off, you need the Tailscale app to connect.";

const OTHER_ADDRESS =
  "This phone was paired on your home network. Pair it again with Tailscale to use this.";

function MacRows(props: {
  readonly mac: InternetMac;
  readonly now: number;
  /** Which Mac, when there is more than one. */
  readonly label: string;
}) {
  const { mac, now, label } = props;
  const { access, change } = mac;
  const wanted = isWanted(access, now);
  return (
    <>
      <SettingSwitch
        icon="globe"
        label={label}
        subtitle={mac.hasAddress || wanted ? doorInWords(access, now) : OTHER_ADDRESS}
        value={wanted}
        disabled={!mac.mayChange || (!mac.hasAddress && !wanted)}
        onValueChange={(on) => change(on ? USUAL_MS : null)}
      />
      {wanted && mac.mayChange ? (
        <ChoiceRow
          icon="clock"
          label="Change time"
          choices={DURATIONS}
          onChoose={(chosen) => change(lengthOf(chosen))}
        />
      ) : null}
    </>
  );
}

/** Nothing while no Mac is connected: only a Mac that hears it can open itself. */
export function InternetSection() {
  const { macs, now } = useInternetMacs();
  if (macs.length === 0) return null;
  const isAnyOn = macs.some(({ access }) => isWanted(access, now));
  return (
    <View className="mt-6">
      <SettingSection title="Away from home" footer={isAnyOn ? WHILE_ON : WHILE_OFF}>
        {macs.map((mac) => (
          <MacRows
            key={mac.key}
            mac={mac}
            now={now}
            label={macs.length > 1 ? mac.name : "Connect without Tailscale"}
          />
        ))}
      </SettingSection>
    </View>
  );
}
