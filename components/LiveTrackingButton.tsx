"use client";

import { usePro } from "@/lib/hooks/usePro";
import { openPro, requirePro } from "@/lib/pro-access";
import { useEffect, useId, useState } from "react";
import {
  getLiveTrackingStatus,
  hasNativeLiveTracking,
  startLiveTracking,
  stopLiveTracking,
  type LiveTrackingStatus,
} from "@/lib/live-tracking";
import type { CSSProperties } from "react";

export function LiveTrackingButton({ mockOn = false, activeOnly = false, style }: { mockOn?: boolean; activeOnly?: boolean; style?: CSSProperties }) {
  const plan = usePro();
  const descriptionId = useId();
  const [status, setStatus] = useState<LiveTrackingStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!hasNativeLiveTracking()) return;
    let mounted = true;
    const refresh = async () => {
      try {
        const next = await getLiveTrackingStatus();
        if (mounted) setStatus(next);
      } catch {
        if (mounted) setError("Live tracking is unavailable. Try reopening OOS.");
      }
    };
    const visibilityChanged = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 5000);
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("pageshow", refresh);
    return () => {
      mounted = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  if (!status?.supported || (activeOnly && !status.active && !error)) return null;

  async function toggle() {
    if (busy || !status) return;
    setBusy(true);
    setError("");
    try {
      if (status.active) {
        await stopLiveTracking();
        setStatus(await getLiveTrackingStatus());
      } else {
        if (!await requirePro("live")) return;
        setStatus(await startLiveTracking());
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Live tracking could not start. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || (mockOn && !status.active);
  const description = status.active
    ? "Uses your location to update aircraft distances while your screen is locked or you use another app. End Ride stops Live Tracking if the ride started it. Otherwise, use Stop Live Tracking to end background location use."
    : "Updates nearby-aircraft distances on your Lock Screen while your screen is locked or you use another app. Uses your location until you stop Live Tracking.";
  return (
    <section aria-label="Live Tracking" className="ss-live-tracking-actions" style={style}>
      <button
        type="button"
        onClick={() => { if (!status.enabled && !status.active) setError("Enable Live Activities for OOS in iPhone Settings."); else void toggle(); }}
        disabled={disabled}
        aria-label={busy ? "Updating Live Tracking" : status.active ? "Stop Live Tracking" : "Start Live Tracking"}
        aria-describedby={descriptionId}
        title={description}
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 44, minHeight: 44, padding: "0 3px", border: 0, background: "transparent", color: "rgb(var(--ss-ui-f6c431, 246, 196, 49))", cursor: busy ? "wait" : "pointer", font: "inherit", opacity: disabled ? 0.6 : 1, touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
      >
        <span className="ss-live-tracking-pill" style={{ background: status.active ? "var(--ss-alert)" : "rgba(var(--ss-ui-050607, 5, 6, 7), .6)", color: status.active ? "#050505" : "var(--ss-alert)" }}>
          <span aria-hidden style={{ width: 5, height: 5, flexShrink: 0, borderRadius: "50%", background: "currentColor", opacity: status.active ? 1 : 0.35 }} />
          {busy ? "Updating…" : status.active ? "Stop Live Tracking" : "Start Live Tracking"}
        </span>
      </button>
      {plan.enabled && plan.ready && !plan.elite && <button
        type="button"
        className="ss-home-become-elite"
        aria-haspopup="dialog"
        onClick={() => openPro("elite")}
      >
        <span>Become Elite</span>
      </button>}
      <span id={descriptionId} className="sr-only">{description}</span>
      {(error || status.message) && <p role="alert" style={{ position: "absolute", left: 0, top: "100%", zIndex: 4, width: "min(270px, 78vw)", padding: 12, borderRadius: 12, background: "rgb(var(--ss-ui-11120e, 17, 18, 14))", border: "1px solid rgba(var(--ss-ui-f6c431, 246, 196, 49), .5)", color: "rgb(var(--ss-ui-f6c431, 246, 196, 49))", fontSize: 14, lineHeight: 1.5, margin: 0, overflowWrap: "anywhere" }}>{error || status.message}</p>}
    </section>
  );
}
