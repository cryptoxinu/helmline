import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { ProviderInstanceIcon } from "../../components/chat/ProviderInstanceIcon";

/** The vendor's mark at text size, in the colour of the text around it. */
export function ProviderIcon(props: {
  readonly driver: string;
  readonly name: string;
  readonly iconUrl?: string | null | undefined;
}) {
  const { driver, name, iconUrl } = props;
  return (
    <ProviderInstanceIcon
      driverKind={ProviderDriverKind.make(driver)}
      displayName={name}
      acpRegistryIconUrl={iconUrl ?? undefined}
      showBadge={false}
      indicatorBackground="var(--sidebar)"
      className="size-4"
      iconClassName="size-3.5 text-current"
    />
  );
}
