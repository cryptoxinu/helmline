import { useShowOutside } from "../adapters/cards";
import { useKeepMacsInformed, useMacsWithCards } from "../adapters/notifications";

/**
 * What the person sees of their threads while the app is closed. It draws nothing here, and goes on
 * while another screen covers Home.
 */
export function Outside() {
  useKeepMacsInformed();
  useShowOutside(useMacsWithCards());
  return null;
}
