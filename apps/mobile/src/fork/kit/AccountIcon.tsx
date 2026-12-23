import { ProviderIcon } from "../../components/ProviderIcon";

export function AccountIcon(props: { readonly driver: string }) {
  return <ProviderIcon provider={props.driver} size={20} />;
}
