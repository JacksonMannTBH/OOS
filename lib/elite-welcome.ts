import { Preferences } from "@capacitor/preferences";

// Installation history stays separate from editable/resettable preferences.
// Native storage survives app updates and a cleared WebView cache.
export const ELITE_WELCOME_SEEN_KEY = "oos_elite_welcome_seen_v1";
let seenThisSession = false;

export async function hasSeenEliteWelcome(): Promise<boolean> {
  if (seenThisSession) return true;
  const { value } = await Preferences.get({ key: ELITE_WELCOME_SEEN_KEY });
  seenThisSession ||= value === "1";
  return seenThisSession;
}

export async function markEliteWelcomeSeen(): Promise<void> {
  seenThisSession = true;
  await Preferences.set({ key: ELITE_WELCOME_SEEN_KEY, value: "1" });
}
