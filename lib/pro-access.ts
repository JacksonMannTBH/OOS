import { Capacitor, registerPlugin } from "@capacitor/core";
import { COLOR_MODE_ELITE_EXPIRY_KEY, updateDevicePreferences } from "./device-preferences";
import { ELITE_BASE_PRODUCT, ELITE_PREVIEW_PRICES, type ElitePrice } from "./elite-pricing";
import { hasMembershipFeature, isEliteFeature, type MembershipFeature } from "./membership-features";

export type ProFeature = MembershipFeature;
export type ProStatus = {
  ready: boolean;
  enabled: boolean;
  pro: boolean;
  elite: boolean;
  development: boolean;
  storeDisconnected?: boolean;
  testingPlan: "free" | "elite" | "store";
  productAvailable: boolean;
  productError?: string | null;
  displayPrice: string | null;
  products?: ElitePrice[];
  trialEligible?: boolean;
  expiresAt: number | null;
  appearanceVerificationPending?: boolean;
};
// Only a confirmed StoreKit eligibility result can advertise the introductory trial.
export function proTrialAvailable(plan: Pick<ProStatus, "ready" | "pro" | "trialEligible">): boolean {
  return plan.ready && !plan.pro && plan.trialEligible === true;
}

export const PRO_CHANGED = "oos:pro-changed";
export const PRO_REQUESTED = "oos:pro-requested";
// The native StoreKit bridge grants Elite after AWS verifies Apple's status.
// Ride recording, stats, Live Tracking, notifications and aircraft paths remain free.
const initial: ProStatus = { enabled: Capacitor.isPluginAvailable("OOSPro"), ready: false, elite: false, pro: !Capacitor.isPluginAvailable("OOSPro"), development: false, testingPlan: "store", productAvailable: false, displayPrice: null, expiresAt: null };
let status = initial;
const listeners = new Set<() => void>();
const billing = registerPlugin<{
  status(): Promise<ProStatus>;
  purchase(options: { productId: string }): Promise<ProStatus & { outcome?: "cancelled" | "pending" }>;
  restore(): Promise<ProStatus>;
  manage(): Promise<void>;
  setTestingPlan(options: { plan: "free" | "elite" | "store" }): Promise<ProStatus>;
}>("OOSPro");

export function proSnapshot() { return status; }
export function proServerSnapshot() { return initial; }
export function subscribePro(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(next: ProStatus) {
  const pro = next.pro || (next.elite ?? false);
  const firstStatus = !status.ready;
  const tierChanged = status.pro !== pro || status.elite !== (next.elite ?? false);
  const expiryChanged = status.expiresAt !== next.expiresAt;
  const appearanceVerificationChanged = Boolean(status.appearanceVerificationPending) !== Boolean(next.appearanceVerificationPending);
  status = { ...next, pro, elite: next.elite ?? false, enabled: Capacitor.isPluginAvailable("OOSPro"), ready: true };
  if (status.enabled && Capacitor.isNativePlatform() && !status.appearanceVerificationPending &&
      (firstStatus || tierChanged || expiryChanged || appearanceVerificationChanged)) {
    const verifiedUntil = status.elite ? status.expiresAt ?? 0 : 0;
    // Only the appearance may use this timestamp while the next launch verifies membership.
    void updateDevicePreferences({ [COLOR_MODE_ELITE_EXPIRY_KEY]: String(verifiedUntil) }).catch(() => {});
  }
  listeners.forEach(listener => listener());
  if (typeof window !== "undefined" && window.dispatchEvent) {
    window.dispatchEvent(new Event(PRO_CHANGED));
    if (firstStatus || tierChanged || appearanceVerificationChanged) window.dispatchEvent(new Event("oos:pro-tier-changed"));
  }
  return status;
}
let refresh: Promise<ProStatus> | null = null;
export function refreshPro(): Promise<ProStatus> {
  return refresh ??= (async () => {
    if (!Capacitor.isPluginAvailable("OOSPro")) return publish({ ...initial, ready: true });
    return publish(await billing.status());
  })().finally(() => { refresh = null; });
}
export function openPro(feature?: ProFeature) {
  if (!status.enabled) return;
  window.dispatchEvent(new CustomEvent(PRO_REQUESTED, { detail: { feature } }));
}
export async function requirePro(feature: ProFeature): Promise<boolean> {
  // Free features must keep working even when StoreKit is unavailable.
  if (!isEliteFeature(feature)) return true;
  const current = await refreshPro();
  if (hasMembershipFeature(current, feature)) return true;
  openPro(feature);
  return false;
}
export async function assertPro(feature: ProFeature) {
  if (!await requirePro(feature)) throw new Error("OOS Elite is required for this feature.");
}
export async function purchasePro(productId = ELITE_BASE_PRODUCT) {
  if (!ELITE_PREVIEW_PRICES.some(product => product.productId === productId)) {
    throw new Error("This monthly amount is unavailable.");
  }
  // Cached pricing must not block an explicit purchase attempt. The native bridge
  // reloads StoreKit products and requires this exact product before checkout.
  const result = await billing.purchase({ productId });
  publish(result);
  return result.outcome;
}
export async function restorePro() { return publish(await billing.restore()); }
export async function managePro() { await billing.manage(); await refreshPro(); }
export async function setProTestingPlan(plan: "free" | "elite" | "store") {
  // A JS preference cannot grant access: native code permits only Debug or explicitly built tester apps.
  const result = await billing.setTestingPlan({ plan });
  return publish(result);
}
