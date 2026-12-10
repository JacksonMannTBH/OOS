import { COLOR_MODE_ELITE_EXPIRY_KEY, getDevicePreference, RIDER_SERVER_PROFILE_KEY, updateDevicePreferences } from "./device-preferences";
import { isColorMode, isTintedColorMode, tintedUIVariables, TINTED_UI_PROPERTIES, type ColorMode } from "./color-mode-palette";
import { assertPro, proSnapshot } from "./pro-access";
import { hasMembershipFeature } from "./membership-features";

export type { ColorMode } from "./color-mode-palette";
export const COLOR_MODE_KEY = "oos_color_mode";
export const COLOR_MODE_EVENT = "oos-color-mode-change";
export const DEFAULT_COLOR_MODE: ColorMode = "color";

function cachedColorModeIsActive(): boolean {
  const expiry = getDevicePreference(COLOR_MODE_ELITE_EXPIRY_KEY);
  if (expiry !== null) {
    const until = Number(expiry);
    return Number.isFinite(until) && until > Date.now();
  }
  // Older installs may already have an Elite profile saved from the server.
  try {
    const profile = JSON.parse(getDevicePreference(RIDER_SERVER_PROFILE_KEY) ?? "null");
    return profile?.elite === true && Number.isFinite(profile.eliteUntil) && profile.eliteUntil > Date.now();
  } catch { return false; }
}

export function readColorMode(): ColorMode {
  if (typeof window === "undefined") return DEFAULT_COLOR_MODE;
  const plan = proSnapshot();
  const verified = plan.ready && !plan.appearanceVerificationPending;
  const active = verified ? hasMembershipFeature(plan, "color-mode") : plan.enabled && cachedColorModeIsActive();
  if (!active) return DEFAULT_COLOR_MODE;
  const saved = getDevicePreference(COLOR_MODE_KEY);
  return isColorMode(saved) ? saved : DEFAULT_COLOR_MODE;
}

export function applyColorMode(mode: ColorMode): void {
  const variables = isTintedColorMode(mode) ? tintedUIVariables(mode) : {};
  for (const element of [document.documentElement, document.body]) {
    for (const property of TINTED_UI_PROPERTIES) {
      const value = variables[property];
      if (value) element.style.setProperty(property, value);
      else element.style.removeProperty(property);
    }
    element.dataset.colorMode = mode;
  }
}

export async function writeColorMode(mode: ColorMode): Promise<void> {
  if (mode !== DEFAULT_COLOR_MODE) {
    const plan = proSnapshot();
    const expired = plan.expiresAt !== null && plan.expiresAt <= Date.now();
    // The regular membership refresh can continue while an active member changes colors.
    if (expired || !hasMembershipFeature(plan, "color-mode")) await assertPro("color-mode");
  }
  await updateDevicePreferences({ [COLOR_MODE_KEY]: mode });
  applyColorMode(readColorMode());
  window.dispatchEvent(new Event(COLOR_MODE_EVENT));
}
