"use client";

import { useState } from "react";
import type { RecordedRide } from "@/lib/ride-recording";
import { RideDialog } from "./RideDialog";
import { useRideAnglesEnabled } from "@/lib/hooks/useRideAnglesEnabled";
import { RideSummaryContent } from "./RideSummaryContent";
import { RideShareDialog } from "./RideShareDialog";

export function RideSummary({ ride, onClose }: { ride: RecordedRide; onClose: () => void }) {
  const showRideAngles = useRideAnglesEnabled();
  const [shareOpen, setShareOpen] = useState(false);
  return <><RideDialog title="Ride summary" className="ss-ride-summary" onClose={onClose}>
    <RideSummaryContent ride={ride} showAngles={showRideAngles} />
    <div className="ss-ride-summary-actions">
      <button type="button" className="ss-ride-secondary" onClick={() => setShareOpen(true)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M12 15V3m-4 4 4-4 4 4M7 11H5v10h14V11h-2" />
        </svg>
        Share
      </button>
      <button type="button" className="ss-ride-primary" onClick={onClose}>Done</button>
    </div>
  </RideDialog>
  {shareOpen && <RideShareDialog ride={ride} showAngles={showRideAngles} onClose={() => setShareOpen(false)} />}
  </>;
}
