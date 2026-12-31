import { ProviderIcon } from "../../components/ProviderIcon";

export function AccountIcon(props: {
  readonly driver: string;
  readonly iconUrl?: string | null | undefined;
}) {
  return <ProviderIcon provider={props.driver} iconUrl={props.iconUrl} size={20} />;
}
