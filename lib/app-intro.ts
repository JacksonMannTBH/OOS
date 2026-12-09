import { Preferences } from "@capacitor/preferences";

export const APP_INTRO_SEEN_KEY = "oos_app_intro_seen_v1";
export const APP_INTRO_CHANGED = "oos:app-intro-changed";
let seenThisSession = false;
let active = false;

export async function hasSeenAppIntro(): Promise<boolean> {
  if (seenThisSession) return true;
  const { value } = await Preferences.get({ key: APP_INTRO_SEEN_KEY });
  seenThisSession ||= value === "1";
  return seenThisSession;
}
export function isAppIntroActive() { return active; }
export function setAppIntroActive(value: boolean) {
  active = value;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(APP_INTRO_CHANGED));
}
export async function markAppIntroSeen() {
  seenThisSession = true;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(APP_INTRO_CHANGED));
  // Keep this outside resettable display preferences, including on native iOS.
  await Preferences.set({ key: APP_INTRO_SEEN_KEY, value: "1" });
}
