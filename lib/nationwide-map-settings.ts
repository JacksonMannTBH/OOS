import { getDevicePreference, updateDevicePreferences } from "./device-preferences";
import { assertPro, proSnapshot } from "./pro-access";
import { hasMembershipFeature } from "./membership-features";

export const NATIONWIDE_MAP_KEY = "oos_nationwide_map_enabled";
export const NATIONWIDE_MAP_EVENT = "oos-nationwide-map-change";

export function readNationwideMapEnabled(): boolean {
  return typeof window !== "undefined" && hasMembershipFeature(proSnapshot(), "nationwide") && getDevicePreference(NATIONWIDE_MAP_KEY) === "1";
}

export async function writeNationwideMapEnabled(enabled: boolean): Promise<void> {
  if (enabled) await assertPro("nationwide");
  await updateDevicePreferences({ [NATIONWIDE_MAP_KEY]: enabled ? "1" : "0" });
  window.dispatchEvent(new Event(NATIONWIDE_MAP_EVENT));
}
