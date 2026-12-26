// The switch that opens this Mac to the internet, in the settings of the Mac it is about.
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerSettings } from "@t3tools/contracts/settings";
import type { InternetAccess } from "@t3tools/fork-core/internet";
import { useUpdateEnvironmentSettings } from "../../hooks/useSettings";

export type InternetSettings = Pick<ServerSettings, "openToInternetUntil" | "internetDoor">;

export const accessOf = (settings: InternetSettings): InternetAccess => ({
  until: settings.openToInternetUntil,
  state: settings.internetDoor,
});

/** @returns opens it for that many milliseconds from now; null shuts it */
export function useSetInternet(environmentId: EnvironmentId): (length: number | null) => void {
  const update = useUpdateEnvironmentSettings(environmentId);
  return (length) =>
    void update({ openToInternetUntil: length === null ? null : Date.now() + length });
}
