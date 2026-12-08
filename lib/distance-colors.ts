import { getDevicePreference, updateDevicePreferences } from "./device-preferences";
import { DEFAULT_DISTANCE_PALETTE, DISTANCE_STATES, distancePalette, isDistancePalette, type DistancePalette } from "./distance-color-palette";
import { assertPro, proSnapshot } from "./pro-access";
import { hasMembershipFeature } from "./membership-features";

export const DISTANCE_PALETTE_KEY = "oos_distance_palette";
export const DISTANCE_PALETTE_EVENT = "oos-distance-palette-change";

export function readDistancePalette(): DistancePalette {
  if (typeof window === "undefined" || !hasMembershipFeature(proSnapshot(), "distance-colors")) return DEFAULT_DISTANCE_PALETTE;
  const saved = getDevicePreference(DISTANCE_PALETTE_KEY);
  return isDistancePalette(saved) ? saved : DEFAULT_DISTANCE_PALETTE;
}

export function applyDistancePalette(value: DistancePalette): void {
  const palette = distancePalette(value);
  for (const element of [document.documentElement, document.body]) {
    element.dataset.distancePalette = value;
    for (const state of DISTANCE_STATES) element.style.setProperty(`--ss-distance-${state}`, palette.colors[state]);
  }
}

export async function writeDistancePalette(value: DistancePalette): Promise<void> {
  if (value !== DEFAULT_DISTANCE_PALETTE) await assertPro("distance-colors");
  await updateDevicePreferences({ [DISTANCE_PALETTE_KEY]: value });
  applyDistancePalette(readDistancePalette());
  window.dispatchEvent(new Event(DISTANCE_PALETTE_EVENT));
}
