import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { ProviderInstanceIcon } from "../../components/chat/ProviderInstanceIcon";

/** The vendor's mark at text size, in the colour of the text around it. */
export function ProviderIcon({ driver, name }: { readonly driver: string; readonly name: string }) {
  return (
    <ProviderInstanceIcon
      driverKind={ProviderDriverKind.make(driver)}
      displayName={name}
      showBadge={false}
      indicatorBackground="var(--sidebar)"
      className="size-4"
      iconClassName="size-3.5 text-current"
    />
  );
}
