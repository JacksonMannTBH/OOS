"use client";
import { useEffect, useState, type ReactNode } from "react";
import { usePro } from "@/lib/hooks/usePro";
import { hasMembershipFeature } from "@/lib/membership-features";
import { hasSeenEliteWelcome, markEliteWelcomeSeen } from "@/lib/elite-welcome";
import { PRO_REQUESTED, proTrialAvailable, openPro, refreshPro, purchasePro, restorePro, managePro, setProTestingPlan, type ProFeature } from "@/lib/pro-access";
import { RideDialog } from "./RideDialog";

export function EliteBadge() {
  const plan = usePro();
  return plan.enabled && plan.ready && !plan.elite
    ? <span className="ss-pro-badge ss-elite-badge">Elite</span>
    : null;
}

export function ProProvider({ children }: { children: ReactNode }) {
  const plan = usePro();
  const [paywall, setPaywall] = useState<{ feature?: ProFeature; welcome?: boolean } | null>(null);
  useEffect(() => {
    if (!plan.enabled) return;
    const show = (event: Event) => setPaywall((event as CustomEvent).detail ?? {});
    const update = () => { if (document.visibilityState === "visible") void refreshPro().catch(() => {}); };
    window.addEventListener(PRO_REQUESTED, show);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("online", update);
    const timer = window.setInterval(update, 30000);
    update();
    return () => { window.removeEventListener(PRO_REQUESTED, show); window.removeEventListener("online", update); document.removeEventListener("visibilitychange", update); clearInterval(timer); };
  }, [plan.enabled]);
  useEffect(() => {
    if (!plan.enabled || !plan.ready || plan.elite) return;
    let disposed = false;
    const welcome = async () => {
      try {
        const seen = await hasSeenEliteWelcome();
        if (!disposed && !seen && document.visibilityState === "visible") {
          setPaywall(current => current ?? { welcome: true });
        }
      } catch { /* Unavailable local storage must not block opening the app. */ }
    };
    const visible = () => { if (document.visibilityState === "visible") void welcome(); };
    document.addEventListener("visibilitychange", visible);
    visible();
    return () => { disposed = true; document.removeEventListener("visibilitychange", visible); };
  }, [plan.enabled, plan.ready, plan.elite]);
  useEffect(() => {
    // Count any actual presentation; existing members should not be promoted
    // later just because their subscription expires. Never grant membership here.
    if (paywall || (plan.enabled && plan.ready && plan.elite)) {
      void markEliteWelcomeSeen().catch(() => { /* In-memory dismissal still holds for this session. */ });
    }
  }, [paywall, plan.enabled, plan.ready, plan.elite]);
  return <>{children}{paywall && <RideDialog title="Out Of Sight Membership" className="ss-pro-dialog" dismissOnBackdrop onClose={() => setPaywall(null)}>
    <ProDetails key={paywall.feature ?? "membership"} onClose={() => setPaywall(null)} />
    {paywall.welcome && <button type="button" className="ss-ride-secondary" onClick={() => setPaywall(null)}>Not now</button>}
  </RideDialog>}</>;
}

export function ProDetails({ onClose }: { onClose?: () => void }) {
  const plan = usePro();
  const trial = false; // Elite launches at $9.99/month with no introductory trial.
  const price = plan.development ? "$9.99" : plan.displayPrice ?? "$9.99";
  const actionLabel = trial ? "Free Trial Week" : `${price}/month`;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setMessage("");
    try { await action(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <div className="ss-pro-details">
    <section className="ss-membership-plan" aria-label="Elite membership">
      <h3 className="ss-membership-plan-name">Elite</h3>
      <ul className="ss-pro-benefits">
        <li>Your rider profile and username</li><li>Custom rider icons</li><li>Map visibility controls</li><li>Speed Sharing</li>
        <li>Nationwide Map</li><li>Color Mode</li><li>Distance colors</li>
      </ul>
      {plan.development ? <button type="button" className="ss-ride-primary" aria-pressed={plan.elite} disabled={busy || !plan.ready || plan.elite}
        onClick={() => void run(() => setProTestingPlan("elite"))}>{busy ? "Please wait…" : actionLabel}</button>
      : <>
        {plan.elite ? <button className="ss-ride-primary" disabled={busy} onClick={() => void run(managePro)}>Manage Subscription</button>
        : <button className="ss-ride-primary" disabled={busy || !plan.ready || !plan.productAvailable} onClick={() => void run(async () => {
          const outcome = await purchasePro();
          if (outcome === "pending") setMessage("Your purchase is awaiting approval.");
          else if (outcome !== "cancelled") onClose?.();
        })}>{busy ? "Please wait…" : actionLabel}</button>}
      </>}
      <p className="ss-pro-fine">{trial ? `After 1 week free, ${price}/month. ` : ""}Renews automatically until canceled. Cancel in your Apple account settings.</p>
      <div className="ss-pro-links">
        {!plan.development && <button disabled={busy} onClick={() => void run(async () => { const result = await restorePro(); setMessage(result.elite ? "Membership restored." : "No active Elite subscription found."); })}>Restore Purchases</button>}
        <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" target="_blank" rel="noreferrer">Terms</a>
        <a href="https://outofsight.live/legal" target="_blank" rel="noreferrer">Privacy</a>
      </div>
      {message && <p role="status" className="ss-ride-error">{message}</p>}
    </section>
  </div>;
}

export function ProFeatureGate({ children, feature, title }: { children: ReactNode; feature: ProFeature; title: string }) {
  const plan = usePro();
  if (hasMembershipFeature(plan, feature)) return <>{children}</>;
  return <section className="ss-pro-locked"><p>{title} <EliteBadge /></p><button className="ss-ride-primary" onClick={() => openPro(feature)}>Explore Elite</button></section>;
}

export function ProRideBoundary({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function ProStatsBoundary({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
