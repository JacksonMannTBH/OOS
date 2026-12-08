"use client";

import { setMapDisplayStyle } from "@/lib/map-display-style";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import maplibregl, { type Map, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  MAP_RIDER_ZOOM,
  MAP_STATE_OVERVIEW_ZOOM,
  MAP_VIEW_CONSTRAINTS,
  getMapOpeningCamera,
  trackMapOpeningCamera,
} from "@/lib/map-opening-camera";
import { getRegionalMapState } from "@/lib/california-regions";
import { useCaliforniaRegion } from "@/lib/hooks/useCaliforniaRegion";
import { useSelectedStateId } from "@/lib/hooks/useSelectedStateId";
import type { Aircraft } from "@/lib/types";
import { aircraftColorForTail } from "@/lib/aircraft-colors";
import { HelicopterIcon } from "./HelicopterIcon";
import { PlaneIcon } from "./PlaneIcon";
import { MapHeadingCone } from "./MapHeadingCone";
import { RiderLayer } from "./RiderLayer";

type Point = { lat: number; lon: number; heading?: number | null };

function PreviewAircraft({ map, aircraft, bearing, layerOrder, onSelect }: {
  map: Map; aircraft: Aircraft; bearing: number; layerOrder: number; onSelect: (aircraft: Aircraft) => void;
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const target = document.createElement("div");
    target.className = "ss-home-map-aircraft";
    target.dataset.tail = aircraft.tail;
    const current = new maplibregl.Marker({ element: target });
    marker.current = current;
    setElement(target);
    return () => { current.remove(); marker.current = null; };
  }, [map]);
  useEffect(() => {
    marker.current?.setLngLat([aircraft.lon!, aircraft.lat!]).addTo(map);
  }, [map, aircraft.lon, aircraft.lat]);
  useEffect(() => {
    if (element) element.style.zIndex = String(layerOrder);
  }, [element, layerOrder]);
  const heading = (aircraft.heading ?? 0) - bearing;
  const color = aircraftColorForTail(aircraft.tail);
  return element && createPortal(<button type="button" className="ss-home-map-aircraft-button"
    aria-label={`View ${aircraft.tail} aircraft details`} onClick={event => {
      event.stopPropagation();
      onSelect(aircraft);
    }}>
    <span className="ss-home-map-aircraft-label" style={{ background: color }}>{aircraft.tail}</span>
    <span aria-hidden="true">{aircraft.role === "patrol" || aircraft.role === "sar"
      ? <HelicopterIcon size={42} heading={heading} />
      : <PlaneIcon size={40} role={aircraft.role} heading={heading} />}</span>
  </button>, element);
}

export default function HomeMapPreview({ rider, aircraft }: { rider: Point | null; aircraft: Aircraft[] }) {
  const stateId = useSelectedStateId();
  const region = useCaliforniaRegion();
  const selectedState = useMemo(() => getRegionalMapState(stateId, region), [stateId, region]);
  const selectedStateRef = useRef(selectedState);
  selectedStateRef.current = selectedState;
  const lastStateRef = useRef(selectedState);
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<Map | null>(null);
  const [bearing, setBearing] = useState(0);
  const popup = useRef<maplibregl.Popup | null>(null);
  const [selectedTail, setSelectedTail] = useState<string | null>(null);
  const orderedAircraft = useMemo(() => aircraft.filter(plane => Number.isFinite(plane.lat) && Number.isFinite(plane.lon))
    .sort((a, b) => a.tail.localeCompare(b.tail)), [aircraft]);
  useEffect(() => {
    const element = popup.current?.getElement();
    if (element) element.style.zIndex = String(orderedAircraft.length + 2);
  }, [orderedAircraft.length, selectedTail]);
  const centeredOnRider = useRef(false);
  const userInteracted = useRef(false);
  const resetPreview = useRef<(() => void) | null>(null);
  const latestRider = useRef(rider);
  latestRider.current = rider;
  useEffect(() => {
    if (!container.current) return;
    const state = selectedStateRef.current;
    const initial = latestRider.current;
    const openingCamera = getMapOpeningCamera();
    const current = new maplibregl.Map({ ...MAP_VIEW_CONSTRAINTS, container: container.current,
      center: openingCamera?.center ?? (initial ? [initial.lon, initial.lat] : [state.centerLon, state.centerLat]),
      zoom: openingCamera?.zoom ?? (initial ? MAP_RIDER_ZOOM : MAP_STATE_OVERVIEW_ZOOM), bearing: openingCamera?.bearing ?? 0, pitch: openingCamera?.pitch ?? 0,
      interactive: true, canvasContextAttributes: { preserveDrawingBuffer: true }, attributionControl: false });
    const stopTrackingCamera = trackMapOpeningCamera(current);
    void import("./RadarMap");
    void import("./RideMap");
    centeredOnRider.current = Boolean(initial || openingCamera);
    userInteracted.current = false;
    setBearing(current.getBearing());
    current.getCanvas().setAttribute("aria-label", "Interactive home map");
    let resetTimer: number | undefined;
    let paused = document.visibilityState !== "visible";
    const pointers = new Set<number>();
    const clearReset = () => { window.clearTimeout(resetTimer); resetTimer = undefined; };
    const recenter = () => {
      clearReset();
      userInteracted.current = false;
      const position = latestRider.current;
      centeredOnRider.current = Boolean(position);
      popup.current?.remove();
      if (position) current.easeTo({ center: [position.lon, position.lat], zoom: MAP_RIDER_ZOOM, bearing: 0, pitch: 0,
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300 });
    };
    resetPreview.current = recenter;
    const scheduleReset = () => {
      clearReset();
      if (!paused && document.visibilityState === "visible" && pointers.size === 0) {
        resetTimer = window.setTimeout(recenter, 15_000);
      }
    };
    const onGesture = (event: { originalEvent?: Event }) => {
      if (event.originalEvent) { userInteracted.current = true; scheduleReset(); }
    };
    const onMoveEnd = () => { if (userInteracted.current) scheduleReset(); };
    const onPointerDown = (event: PointerEvent) => {
      pointers.add(event.pointerId);
      userInteracted.current = true;
      clearReset();
    };
    const onPointerEnd = (event: PointerEvent) => { if (pointers.delete(event.pointerId)) scheduleReset(); };
    const onInteraction = () => { userInteracted.current = true; scheduleReset(); };
    const pause = () => { paused = true; pointers.clear(); clearReset(); };
    const resume = () => { paused = false; scheduleReset(); };
    const visibility = () => { if (document.visibilityState === "visible") resume(); else pause(); };
    const element = container.current;
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("wheel", onInteraction, { passive: true });
    element.addEventListener("keydown", onInteraction);
    element.addEventListener("keyup", onInteraction);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    document.addEventListener("pause", pause);
    document.addEventListener("resume", resume);
    document.addEventListener("visibilitychange", visibility);
    current.on("movestart", onGesture);
    current.on("zoomstart", onGesture);
    current.on("moveend", onMoveEnd);
    current.on("rotate", () => setBearing(current.getBearing()));
    const stopColorMode = setMapDisplayStyle(current, "radar");
    current.on("load", () => {
      // Saved state/region and GPS can resolve while the style is loading.
      // Use their latest values without replacing a transferred or user-adjusted view.
      if (!openingCamera && !userInteracted.current) {
        const position = latestRider.current;
        const latestState = selectedStateRef.current;
        current.jumpTo({
          center: position ? [position.lon, position.lat] : [latestState.centerLon, latestState.centerLat],
          zoom: position ? MAP_RIDER_ZOOM : MAP_STATE_OVERVIEW_ZOOM,
        });
        centeredOnRider.current = Boolean(position);
      }
      lastStateRef.current = selectedStateRef.current;
      current.addSource("preview-points", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      current.addLayer({ id: "preview-points", type: "circle", source: "preview-points", paint: {
        "circle-radius": 5,
        "circle-color": "#8bd2ff",
        "circle-stroke-width": 1.5, "circle-stroke-color": "#fff" } });
      setMap(current);
      scheduleReset();
    });
    const resize = new ResizeObserver(() => current.resize());
    resize.observe(container.current);
    return () => {
      clearReset(); resetPreview.current = null;
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("wheel", onInteraction);
      element.removeEventListener("keydown", onInteraction);
      element.removeEventListener("keyup", onInteraction);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      document.removeEventListener("pause", pause);
      document.removeEventListener("resume", resume);
      document.removeEventListener("visibilitychange", visibility);
      resize.disconnect(); stopTrackingCamera(); popup.current?.remove(); stopColorMode(); current.remove();
    };
  }, []);
  useEffect(() => {
    if (!map) return;
    const previous = lastStateRef.current;
    lastStateRef.current = selectedState;
    if (previous.code === selectedState.code && previous.centerLat === selectedState.centerLat
      && previous.centerLon === selectedState.centerLon) return;
    userInteracted.current = true;
    map.easeTo({ center: [selectedState.centerLon, selectedState.centerLat], zoom: MAP_STATE_OVERVIEW_ZOOM,
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300 });
  }, [map, selectedState]);
  useEffect(() => {
    if (!map) return;
    const points: GeoJSON.Feature[] = [];
    if (rider) {
      points.push({ type: "Feature", properties: { rider: true }, geometry: { type: "Point", coordinates: [rider.lon, rider.lat] } });
      if (!centeredOnRider.current && !userInteracted.current) {
        centeredOnRider.current = true;
        map.jumpTo({ center: [rider.lon, rider.lat], zoom: MAP_RIDER_ZOOM });
      }
    }
    (map.getSource("preview-points") as GeoJSONSource)?.setData({ type: "FeatureCollection", features: points });
  }, [map, rider]);
  useEffect(() => {
    if (!map) return;
    const ready = () => {
      if (map.isMoving()) return;
      map.off("render", ready);
      window.dispatchEvent(new Event("oos:home-map-ready"));
    };
    map.on("render", ready);
    map.triggerRepaint();
    return () => { map.off("render", ready); };
  }, [map]);
  const selectAircraft = (plane: Aircraft) => {
    if (!map || plane.lat == null || plane.lon == null) return;
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = plane.tail;
    const model = document.createElement("div");
    model.textContent = plane.model ?? "Aircraft";
    const link = document.createElement("a");
    link.href = `/map?tail=${encodeURIComponent(plane.tail)}`;
    link.textContent = "View on full map";
    details.append(name, model, link);
    popup.current?.remove();
    setSelectedTail(plane.tail);
    popup.current = new maplibregl.Popup({ className: "ss-home-map-popup", offset: 24 })
      .setLngLat([plane.lon, plane.lat]).setDOMContent(details).addTo(map);
    popup.current.getElement().style.zIndex = String(orderedAircraft.length + 2);
    popup.current.on("close", () => setSelectedTail(current => current === plane.tail ? null : current));
  };
  return <><div ref={container} style={{ position: "absolute", inset: 0, background: "var(--ss-map-background, #121515)", isolation: "isolate" }} /><MapHeadingCone map={map} rider={rider} />
    <RiderLayer map={map} />
    {map && orderedAircraft.map((plane, index) =>
      <PreviewAircraft key={plane.tail} map={map} aircraft={plane} bearing={bearing}
        layerOrder={selectedTail === plane.tail ? orderedAircraft.length + 1 : index + 1} onSelect={selectAircraft} />)}
    {map && rider && <button type="button" aria-label="Center preview on your location" onClick={() => resetPreview.current?.()}
      style={{ position: "absolute", right: 10, bottom: 10, zIndex: 2, width: 44, height: 44, display: "grid", placeItems: "center", border: 0, borderRadius: 12, background: "rgba(5,5,5,.82)", color: "var(--ss-fg0)", cursor: "pointer" }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="6" /><path d="M12 2v4m0 12v4M2 12h4m12 0h4" /><circle cx="12" cy="12" r="1" /></svg>
    </button>}
  </>;
}
