"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RecordedRide } from "@/lib/ride-recording";
import { renderRideShareImage, rideShareFilename } from "@/lib/ride-share-card";
import { shareRideImage } from "@/lib/ride-image-share";
import { Logo } from "./brand/Logo";
import { RideDialog } from "./RideDialog";
import { RideSummaryContent } from "./RideSummaryContent";

export function RideShareDialog({ ride, showAngles, onClose }: { ride: RecordedRide; showAngles: boolean; onClose: () => void }) {
  const [includeRoute, setIncludeRoute] = useState(Boolean(ride.route?.length));
  const [includeTopSpeed, setIncludeTopSpeed] = useState(true);
  const summary = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [image, setImage] = useState<{ key: string; url: string; blob: Blob } | null>(null);
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  const [saved, setSaved] = useState(false);
  const key = `${ride.id}:${includeRoute}:${includeTopSpeed}:${showAngles}:${attempt}`;
  const ready = image?.key === key ? image : null;

  useEffect(() => {
    if (!summary.current) return;
    const capture = new AbortController();
    let url: string | null = null;
    setError(""); setSaved(false);
    void renderRideShareImage(summary.current, capture.signal).then(blob => {
      if (capture.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setImage({ key, url, blob });
    }).catch(() => {
      if (!capture.signal.aborted) setError("Could not create the image. Please try again.");
    });
    return () => { capture.abort(); if (url) URL.revokeObjectURL(url); };
  }, [ride, key]);

  async function share() {
    if (!ready || sharing) return;
    setSharing(true); setError(""); setSaved(false);
    try { setSaved(await shareRideImage(ready.blob, rideShareFilename(ride)) === "saved"); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not share the image. Please try again."); }
    finally { setSharing(false); }
  }

  return <>
    {createPortal(<div ref={summary} className="ss-ride-dialog ss-ride-summary ss-ride-share-capture" aria-hidden="true">
      <header className="ss-ride-share-brand"><Logo size={36} markSize={48} wordmark /></header>
      <RideSummaryContent ride={ride} showAngles={showAngles} includeRoute={includeRoute} includeTopSpeed={includeTopSpeed} capture />
    </div>, document.body)}
    <RideDialog title="Ride image" hideTitle className="ss-ride-share" onClose={sharing ? undefined : onClose}>
      <div className="ss-ride-share-layout">
        <div className="ss-ride-share-preview" aria-busy={!ready && !error}>
          {ready ? <img src={ready.url} alt="Ride summary image preview" />
            : <p role="status">{error ? "Image unavailable" : "Creating image…"}</p>}
        </div>
        <div className="ss-ride-share-controls">
          <div className="ss-ride-share-options">
            {Boolean(ride.route?.length) && <label><input type="checkbox" checked={includeRoute} disabled={sharing}
              onChange={event => setIncludeRoute(event.target.checked)} />Route</label>}
            <label><input type="checkbox" checked={includeTopSpeed} disabled={sharing}
              onChange={event => setIncludeTopSpeed(event.target.checked)} />Top speed</label>
          </div>
          {error && <p role="alert" className="ss-ride-error">{error}</p>}
          {!ready && error && <button type="button" className="ss-ride-secondary" onClick={() => setAttempt(value => value + 1)}>Try again</button>}
          {saved && <p role="status" className="ss-ride-share-saved">Download started.</p>}
          <button type="button" className="ss-ride-primary" disabled={!ready || sharing} onClick={() => void share()}>
            {sharing ? "Sharing…" : "Share"}
          </button>
          <button type="button" className="ss-ride-secondary" disabled={sharing} onClick={onClose}>Back</button>
        </div>
      </div>
    </RideDialog>
  </>;
}
