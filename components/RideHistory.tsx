"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getRecordedRide, getRideHistory, RIDE_RECORDING_CHANGED, type RecordedRide, type RideHistoryStatus } from "@/lib/ride-recording";
import { useRideSummaryDeferred } from "@/lib/ride-summary-transition";
import { rideDateTime, rideDistance, rideDuration, rideSpeed } from "@/lib/ride-history-format";
import { useRouter, useSearchParams } from "next/navigation";
import { RideDialog } from "./RideDialog";
import { RideSummary } from "./RideSummary";

export function RideHistory({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [history, setHistory] = useState<RideHistoryStatus | null>(null);
  const [error, setError] = useState("");
  const summaryDeferred = useRideSummaryDeferred();
  const [selected, setSelected] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const router = useRouter();
  const params = useSearchParams();
  const summaryId = params.get("rideSummary");
  const selectedId = summaryId || selected;
  useEffect(() => {
    if (!open || selectedId) return;
    let cancelled = false;
    let generation = 0;
    const refresh = async () => {
      const request = ++generation;
      setError("");
      try {
        const value = await getRideHistory();
        if (!cancelled && request === generation) setHistory(value);
      } catch (cause) {
        if (!cancelled && request === generation) setError(cause instanceof Error ? cause.message : "Could not load rides. Try opening Recent Rides again.");
      }
    };
    setHistory(null);
    void refresh();
    window.addEventListener(RIDE_RECORDING_CHANGED, refresh);
    return () => { cancelled = true; window.removeEventListener(RIDE_RECORDING_CHANGED, refresh); };
  }, [open, selectedId]);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const rows = Array.from(list.children).slice(0, 5);
    const sizeList = () => {
      const first = rows[0]?.getBoundingClientRect();
      const last = rows.at(-1)?.getBoundingClientRect();
      if (first && last) list.style.maxHeight = `${last.bottom - first.top}px`;
    };
    sizeList();
    const observer = new ResizeObserver(sizeList);
    rows.forEach(row => observer.observe(row));
    return () => observer.disconnect();
  }, [open, selectedId, history?.rides, error]);
  function close() {
    setSelected(null);
    if (summaryId) router.replace("/home", { scroll: false });
  }
  return <>
    {open && !selectedId && <RideDialog title="Recent Rides" className="ss-recent-rides" onClose={onClose}>
    {error ? <p role="alert" className="ss-ride-error">{error}</p>
      : !history ? <p role="status">Loading rides…</p>
      : !history.supported ? <p>Ride summaries are available in the iPhone app.</p>
      : history.rides.length === 0 ? <p>No rides yet. Start a ride to save your first summary.</p>
      : <ul ref={listRef} className="ss-ride-history" aria-label="Saved rides" tabIndex={0}>
      {history.rides.map(ride => <li key={ride.id}>
        <button type="button" onClick={() => setSelected(ride.id)}>
          <span><span className="ss-ride-date">{rideDateTime(ride)}</span>
            <span className="ss-ride-row-stats">{rideDistance(ride)} · {rideDuration(ride.durationSeconds)} · Top {rideSpeed(ride)}</span>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      </li>)}
    </ul>}
    <button type="button" className="ss-ride-secondary" onClick={onClose}>Done</button>
    </RideDialog>}
    {selectedId && !summaryDeferred && <SavedRideSummary key={selectedId} id={selectedId} onClose={close} />}
  </>;
}

function SavedRideSummary({ id, onClose }: { id: string; onClose: () => void }) {
  const [ride, setRide] = useState<RecordedRide | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError("");
    void getRecordedRide(id).then(value => {
      if (!cancelled) setRide(value);
    }).catch(cause => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load this ride. Please try again.");
    });
    return () => { cancelled = true; };
  }, [id, attempt]);
  if (ride) return <RideSummary ride={ride} onClose={onClose} />;
  return <RideDialog title="Ride summary" onClose={onClose}>
    {error ? <><p role="alert" className="ss-ride-error">{error}</p>
      <button className="ss-ride-secondary" onClick={() => setAttempt(value => value + 1)}>Try again</button></>
      : <p role="status">Loading ride…</p>}
    <button className="ss-ride-primary" onClick={onClose}>Done</button>
  </RideDialog>;
}
