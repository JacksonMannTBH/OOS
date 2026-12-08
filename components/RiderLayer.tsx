"use client";
import { useEffect } from "react";
import maplibregl, { type Map as MaplibreMap } from "maplibre-gl";
import { DINKIE_RIDER_ICONS } from "@/lib/elite-rider-icons";
import { subscribeRiders } from "@/lib/rider-feed";
import { ownRiderID } from "@/lib/rider-profile-client";
import { rideDuration } from "@/lib/ride-history-format";
import { RIDER_MIN_MAP_ZOOM, RIDER_MAX_MAP_ZOOM, type SharedRider } from "@/lib/rider-sharing";

// Opt-in phone preview only. This synthetic point never enters the shared feed.
const TEST_RIDER_ENABLED = process.env.NEXT_PUBLIC_OOS_TEST_RIDER === "true";
const TEST_RIDER_ID = "00000000-0000-4000-8000-000000000245";

export function RiderLayer({ map, enabled = true }: { map: MaplibreMap | null; enabled?: boolean }) {
  useEffect(() => {
    if (!map || !enabled) return;
    const entries = new Map<string, { marker: maplibregl.Marker; popup: maplibregl.Popup; button: HTMLButtonElement; name: HTMLElement; speed: HTMLElement; speedRow: HTMLElement; distance: HTMLElement; duration: HTMLElement; icon: HTMLElement }>();
    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastBounds = "";
    let generation = 0;
    let testRider: SharedRider | undefined;
    const visibleAtZoom = () => {
      const zoom = map.getZoom();
      return zoom >= RIDER_MIN_MAP_ZOOM && zoom < RIDER_MAX_MAP_ZOOM;
    };
    function sizeMarkers() {
      const fraction = Math.max(0, Math.min(1, (map!.getZoom() - RIDER_MIN_MAP_ZOOM) / (RIDER_MAX_MAP_ZOOM - RIDER_MIN_MAP_ZOOM)));
      const size = 16 + 14 * fraction;
      const pixels = `${size.toFixed(2)}px`;
      for (const e of entries.values()) {
        if (e.button.style.getPropertyValue("--ss-rider-marker-size") === pixels) continue;
        e.button.style.setProperty("--ss-rider-marker-size", pixels);
        e.popup.setOffset(size / 2 + 6);
      }
    }
    function clear() { for (const e of entries.values()) { e.popup.remove(); e.marker.remove(); } entries.clear(); }
    function hide() {
      generation++;
      clearTimeout(timer); timer=undefined;
      const stop=unsubscribe; unsubscribe=undefined; lastBounds="";
      stop?.(); clear();
    }
    function render(riders: SharedRider[]) {
      if (!visibleAtZoom()) { clear(); return; }
      if (TEST_RIDER_ENABLED) {
        if (!testRider) {
          const center = map!.getCenter().wrap(), now = Date.now();
          // Keep the demo southwest of the opening center, stationary across zooms.
          testRider = { id: TEST_RIDER_ID, username: "Test rider", icon: "eye",
            lat: Math.max(-85, Math.min(85, center.lat - .05)), lon: ((center.lng - .08 + 540) % 360) - 180,
            speedMps: 35 / 2.236936, distanceMeters: 18.4 * 1609.344, durationSeconds: 42 * 60,
            capturedAt: now, expiresAt: now + 45_000, version: 1 };
        }
        riders = [...riders, testRider];
      }
      const keep = new Set(riders.filter(r => r.id !== ownRiderID()).map(r => r.id));
      for (const [id,e] of entries) if (!keep.has(id)) { e.popup.remove(); e.marker.remove(); entries.delete(id); }
      for (const r of riders) {
        if (!keep.has(r.id)) continue;
        let e = entries.get(r.id);
        if (!e) {
          const button = document.createElement("button"); button.type="button"; button.className="ss-rider-marker";
          const icon = document.createElement("span"); icon.className="ss-rider-marker__icon"; button.append(icon);
          const details = document.createElement("div"); details.className="ss-rider-popup";
          const header = document.createElement("div"); header.className="ss-rider-popup__header";
          const name = document.createElement("strong");
          const elite = document.createElement("span"); elite.className="ss-rider-popup__elite"; elite.textContent="Elite";
          header.append(name,elite);
          const stats = document.createElement("dl"); stats.className="ss-rider-popup__stats";
          const stat = (title: string) => { const row=document.createElement("div"), term=document.createElement("dt"), value=document.createElement("dd"); term.textContent=title; row.append(term,value); stats.append(row); return {row,value}; };
          const speed=stat("Speed"), distance=stat("Distance"), duration=stat("Duration"); details.append(header,stats);
          const popup = new maplibregl.Popup({ offset: 22, closeButton: false, closeOnClick: true, maxWidth: "280px", className: "ss-rider-popup-shell" }).setDOMContent(details);
          const marker = new maplibregl.Marker({ element: button }).setLngLat([r.lon,r.lat]).addTo(map!);
          button.addEventListener("click", event => { event.stopPropagation(); if (!visibleAtZoom()) return; if (popup.isOpen()) popup.remove(); else { for (const other of entries.values()) other.popup.remove(); popup.setLngLat(marker.getLngLat()).addTo(map!); } });
          e={ marker,popup,button,name,speed:speed.value,speedRow:speed.row,distance:distance.value,duration:duration.value,icon }; entries.set(r.id,e);
        }
        e.marker.setLngLat([r.lon,r.lat]); e.popup.setLngLat([r.lon,r.lat]); e.name.textContent=r.username;
        e.speed.textContent=r.speedMps === undefined ? "" : `${Math.round(r.speedMps*2.236936)} MPH`;
        e.speedRow.hidden=r.speedMps === undefined;
        e.distance.textContent=r.distanceMeters === undefined ? "—" : `${(r.distanceMeters/1609.344).toFixed(1)} mi`;
        e.duration.textContent=r.durationSeconds === undefined ? "—" : rideDuration(r.durationSeconds);
        e.button.setAttribute("aria-label",`Rider ${r.username}${r.speedMps === undefined ? "" : `, ${Math.round(r.speedMps*2.236936)} miles per hour`}`);
        if (e.icon.dataset.icon !== r.icon) {
          const sprite=DINKIE_RIDER_ICONS.find(i=>i.id===r.icon)!;
          const svg=document.createElementNS("http://www.w3.org/2000/svg","svg"); svg.setAttribute("viewBox",sprite.mapViewBox); svg.setAttribute("shape-rendering","crispEdges"); svg.setAttribute("aria-hidden","true");
          const path=document.createElementNS("http://www.w3.org/2000/svg","path"); path.setAttribute("d",sprite.path); path.setAttribute("fill","currentColor"); svg.append(path);
          e.icon.replaceChildren(svg); e.icon.dataset.icon=r.icon;
        }
      }
      sizeMarkers();
    }
    function update() {
      if (!visibleAtZoom()) { hide(); return; }
      // Make the local test point available even with no riders or network.
      if (TEST_RIDER_ENABLED && !entries.has(TEST_RIDER_ID)) render([]);
      const b=map!.getBounds(), c=map!.getCenter();
      // Pad and quantize interest bounds so GPS-follow camera movement does
      // not reconnect every second while riding.
      const cx=Math.round(c.lng*10)/10,cy=Math.round(c.lat*10)/10;
      const bounds={ west: Math.max(-180,cx-4,Math.floor((b.getWest()-.05)*10)/10), east: Math.min(180,cx+4,Math.ceil((b.getEast()+.05)*10)/10), south: Math.max(-90,cy-4,Math.floor((b.getSouth()-.05)*10)/10), north: Math.min(90,cy+4,Math.ceil((b.getNorth()+.05)*10)/10) };
      const key=JSON.stringify(Object.values(bounds).map(n=>Math.round(n*1000)/1000));
      if (key===lastBounds) return;
      const request=++generation;
      lastBounds=key; unsubscribe?.();
      unsubscribe=subscribeRiders(bounds,riders=>{ if(request===generation)render(riders); });
    }
    const moved=()=>{ clearTimeout(timer); timer=setTimeout(update,300); };
    const zoomed=()=>{
      // Hide during the gesture, not after the debounced moveend callback.
      if (!visibleAtZoom()) hide();
      else { sizeMarkers(); if (!unsubscribe) moved(); }
    };
    map.on("zoom",zoomed); map.on("moveend",moved); update();
    return ()=>{ map.off("zoom",zoomed); map.off("moveend",moved); hide(); };
  },[map,enabled]);
  return null;
}
