"use client";

import { useEffect, type RefObject } from "react";
import maplibregl, { type Map as MaplibreMap, type Point } from "maplibre-gl";
import { DINKIE_RIDER_ICONS } from "@/lib/elite-rider-icons";
import { usePro } from "@/lib/hooks/usePro";
import { openPro } from "@/lib/pro-access";
import { subscribeRiders } from "@/lib/rider-feed";
import { ownRiderID } from "@/lib/rider-profile-client";
import { rideDuration } from "@/lib/ride-history-format";
import { RIDER_MIN_MAP_ZOOM, RIDER_MAX_MAP_ZOOM, riderViewportBounds, type SharedRider } from "@/lib/rider-sharing";

// Opt-in phone preview only. This synthetic point never enters the shared feed.
const TEST_RIDER_ENABLED = process.env.NEXT_PUBLIC_OOS_TEST_RIDER === "true";
const TEST_RIDER_ID = "00000000-0000-4000-8000-000000000245";
const GROUP_DISTANCE = 48;
const CARD_MARGIN = 12;
const GROUPED_ICON_SIZE = 18;

type RiderGroup = { point: Point; riders: [SharedRider, ...SharedRider[]] };
type RiderPin = {
  marker: maplibregl.Marker;
  popup: maplibregl.Popup;
  button: HTMLButtonElement;
  contents: HTMLDivElement;
  riders: SharedRider[];
};

function groupRiders(map: MaplibreMap, riders: SharedRider[]): RiderGroup[] {
  const groups: RiderGroup[] = [];
  const cells = new Map<string, RiderGroup[]>();
  const center = map.getCenter().lng;
  for (const rider of riders) {
    const lon = map.getRenderWorldCopies() ? rider.lon + 360 * Math.round((center - rider.lon) / 360) : rider.lon;
    const point = map.project([lon, rider.lat]);
    const x = Math.floor(point.x / GROUP_DISTANCE), y = Math.floor(point.y / GROUP_DISTANCE);
    let nearby: RiderGroup | undefined;
    for (let dx = -1; dx <= 1 && !nearby; dx++) {
      for (let dy = -1; dy <= 1 && !nearby; dy++) {
        nearby = cells.get(`${x + dx},${y + dy}`)?.find(group => point.dist(group.point) < GROUP_DISTANCE);
      }
    }
    if (nearby) {
      nearby.riders.push(rider);
    } else {
      const group: RiderGroup = { point, riders: [rider] };
      groups.push(group);
      const key = `${x},${y}`;
      const cell = cells.get(key);
      if (cell) cell.push(group);
      else cells.set(key, [group]);
    }
  }
  return groups;
}

function riderIcon(rider: SharedRider) {
  const icon = document.createElement("span");
  icon.className = "ss-rider-marker__icon";
  icon.setAttribute("aria-hidden", "true");
  const sprite = DINKIE_RIDER_ICONS.find(item => item.id === rider.icon)!;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", sprite.mapViewBox);
  svg.setAttribute("shape-rendering", "shapeRendering" in sprite ? sprite.shapeRendering : "crispEdges");
  if ("displayScale" in sprite) svg.style.transform = `scale(${sprite.displayScale})`;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", sprite.path);
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  icon.append(svg);
  return icon;
}

function riderDetails(rider: SharedRider, grouped: boolean, membershipEnabled: boolean) {
  const details = document.createElement("div");
  details.className = "ss-rider-popup";
  const header = document.createElement("div");
  header.className = "ss-rider-popup__header";
  const name = document.createElement("strong");
  name.textContent = rider.username;
  const elite = membershipEnabled ? document.createElement("button") : document.createElement("span");
  elite.className = "ss-rider-popup__elite";
  elite.textContent = "Elite";
  if (elite instanceof HTMLButtonElement) {
    elite.type = "button";
    elite.setAttribute("aria-label", "Elite membership");
    elite.addEventListener("click", event => {
      event.stopPropagation();
      openPro("elite");
    });
  }
  if (grouped) header.append(riderIcon(rider));
  header.append(name, elite);
  const stats = document.createElement("dl");
  stats.className = "ss-rider-popup__stats";
  function stat(title: string, reading: string) {
    const row = document.createElement("div");
    const term = document.createElement("dt"), value = document.createElement("dd");
    term.textContent = title;
    value.textContent = reading;
    row.append(term, value);
    stats.append(row);
  }
  if (rider.speedMps !== undefined) stat("Speed", `${Math.round(rider.speedMps * 2.236936)} MPH`);
  stat("Distance", rider.distanceMeters === undefined ? "—" : `${(rider.distanceMeters / 1609.344).toFixed(1)} mi`);
  stat("Duration", rider.durationSeconds === undefined ? "—" : rideDuration(rider.durationSeconds));
  details.append(header, stats);
  return details;
}

export function RiderLayer({ map, enabled = true, topOverlay }: {
  map: MaplibreMap | null;
  enabled?: boolean;
  topOverlay?: RefObject<HTMLElement>;
}) {
  const { enabled: membershipEnabled } = usePro();
  useEffect(() => {
    if (!map || !enabled) return;
    const view = map;
    const pins = new Map<string, RiderPin>();
    let riders: SharedRider[] = [];
    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastBounds = "";
    let generation = 0;
    let testRider: SharedRider | undefined;

    function visibleAtZoom() {
      const zoom = view.getZoom();
      return zoom >= RIDER_MIN_MAP_ZOOM && zoom < RIDER_MAX_MAP_ZOOM;
    }
    function hide() {
      generation++;
      clearTimeout(timer);
      timer = undefined;
      const stop = unsubscribe;
      unsubscribe = undefined;
      lastBounds = "";
      stop?.();
      riders = [];
      for (const pin of pins.values()) { pin.popup.remove(); pin.marker.remove(); }
      pins.clear();
    }
    function fitOpenCard(pin: RiderPin) {
      const bounds = view.getContainer().getBoundingClientRect();
      const top = Math.max(bounds.top, topOverlay?.current?.getBoundingClientRect().bottom ?? bounds.top) + CARD_MARGIN;
      const bottom = bounds.bottom - CARD_MARGIN;
      const shell = pin.popup.getElement();
      const marker = pin.button.getBoundingClientRect();
      const chromeHeight = shell.offsetHeight - pin.contents.offsetHeight;
      const bodyHeight = Math.max(0, bottom - top - chromeHeight - marker.height);
      pin.contents.style.setProperty("--ss-rider-card-height", `${bodyHeight}px`);

      // Make room by moving the map and pin together, so the card can stay centered above the pin.
      const card = shell.getBoundingClientRect();
      const x = card.left < bounds.left + CARD_MARGIN
        ? card.left - bounds.left - CARD_MARGIN
        : Math.max(0, card.right - bounds.right + CARD_MARGIN);
      const y = card.top < top ? card.top - top : Math.max(0, marker.bottom - bottom);
      if (Math.abs(x) > 1 || Math.abs(y) > 1) view.panBy([x, y], { duration: 180 });
    }

    function createPin(): RiderPin {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ss-rider-marker";
      const contents = document.createElement("div");
      contents.className = "ss-rider-popup__contents";
      const popup = new maplibregl.Popup({
        anchor: "bottom",
        closeButton: false,
        closeOnClick: true,
        focusAfterOpen: false,
        maxWidth: "none",
        className: "ss-rider-popup-shell",
      }).setDOMContent(contents);
      const marker = new maplibregl.Marker({ element: button });
      const pin: RiderPin = { marker, popup, button, contents, riders: [] };
      button.addEventListener("click", event => {
        event.stopPropagation();
        if (!visibleAtZoom() || !button.isConnected) return;
        if (popup.isOpen()) { popup.remove(); return; }
        for (const pin of pins.values()) pin.popup.remove();
        popup.setLngLat(marker.getLngLat()).addTo(view);
        fitOpenCard(pin);
        if (event.detail === 0) contents.querySelector("button")?.focus({ preventScroll: true });
      });
      return pin;
    }
    function render() {
      const fraction = (view.getZoom() - RIDER_MIN_MAP_ZOOM) / (RIDER_MAX_MAP_ZOOM - RIDER_MIN_MAP_ZOOM);
      const size = 15 + 15 * fraction;
      const keep = new Set<string>();
      for (const group of groupRiders(view, riders)) {
        const first = group.riders[0];
        const location: [number, number] = [first.lon, first.lat];
        const grouped = group.riders.length > 1;
        keep.add(first.id);
        let pin = pins.get(first.id);
        if (!pin) {
          pin = createPin();
          pin.marker.setLngLat(location).addTo(view);
          pins.set(first.id, pin);
        }
        const pixels = `${size.toFixed(2)}px`;
        const resized = pin.button.style.getPropertyValue("--ss-rider-marker-size") !== pixels;
        if (resized) pin.button.style.setProperty("--ss-rider-marker-size", pixels);
        if (resized || (pin.riders.length > 1) !== grouped) {
          pin.popup.setOffset([0, 1 - (grouped ? GROUPED_ICON_SIZE : size) / 2]);
        }
        if (pin.riders.length === group.riders.length && pin.riders.every((rider, i) => rider === group.riders[i])) continue;
        pin.riders = group.riders;
        pin.marker.setLngLat(location);
        pin.popup.setLngLat(location);
        pin.button.classList.toggle("ss-rider-marker--group", grouped);
        if (grouped) {
          const icons = document.createElement("span");
          icons.className = "ss-rider-marker__group";
          icons.style.setProperty("--ss-rider-group-icon-size", `${GROUPED_ICON_SIZE}px`);
          icons.setAttribute("aria-hidden", "true");
          const count = document.createElement("span");
          count.className = "ss-rider-marker__count";
          count.textContent = String(group.riders.length);
          icons.append(...group.riders.slice(0, 2).map(riderIcon), count);
          pin.button.replaceChildren(icons);
        } else {
          pin.button.replaceChildren(riderIcon(first));
        }
        pin.button.setAttribute("aria-label", grouped ? `${group.riders.length} Elite riders` :
          `Rider ${first.username}${first.speedMps === undefined ? "" : `, ${Math.round(first.speedMps * 2.236936)} miles per hour`}`);
        pin.contents.replaceChildren(...group.riders.map(rider => riderDetails(rider, grouped, membershipEnabled)));
      }
      for (const [id, pin] of pins) {
        if (keep.has(id)) continue;
        pin.popup.remove();
        pin.marker.remove();
        pins.delete(id);
      }
    }
    function setRiders(current: SharedRider[]) {
      if (!visibleAtZoom()) return;
      if (TEST_RIDER_ENABLED) {
        if (!testRider) {
          const center = view.getCenter().wrap(), now = Date.now();
          testRider = { id: TEST_RIDER_ID, username: "Test rider", icon: "eye",
            lat: Math.max(-85, Math.min(85, center.lat - .05)), lon: ((center.lng - .08 + 540) % 360) - 180,
            speedMps: 35 / 2.236936, distanceMeters: 18.4 * 1609.344, durationSeconds: 42 * 60,
            capturedAt: now, expiresAt: now + 45_000, version: 1 };
        }
        current = [...current, testRider];
      }
      const own = ownRiderID();
      riders = current.filter(rider => rider.id !== own).sort((a, b) => a.id.localeCompare(b.id));
      render();
    }
    function update() {
      if (!visibleAtZoom()) { hide(); return; }
      const bounds = view.getBounds();
      const areas = riderViewportBounds({ west: bounds.getWest(), east: bounds.getEast(),
        south: bounds.getSouth(), north: bounds.getNorth() }, view.getCenter());
      const key = JSON.stringify(areas);
      if (key === lastBounds) { render(); return; }
      const request = ++generation;
      lastBounds = key;
      unsubscribe?.();
      if (TEST_RIDER_ENABLED && !testRider) setRiders([]);
      unsubscribe = subscribeRiders(areas, current => { if (request === generation) setRiders(current); });
    }
    function moved() { clearTimeout(timer); timer = setTimeout(update, 300); }
    function resized() {
      for (const pin of pins.values()) {
        if (pin.popup.isOpen()) { fitOpenCard(pin); break; }
      }
      moved();
    }
    function cameraChanged() {
      // Hide during the gesture, before the debounced moveend callback.
      if (!visibleAtZoom()) hide();
      else { render(); if (!unsubscribe) moved(); }
    }
    view.on("zoom", cameraChanged);
    view.on("rotate", cameraChanged);
    view.on("pitch", cameraChanged);
    view.on("moveend", moved);
    view.on("resize", resized);
    update();
    return () => {
      view.off("zoom", cameraChanged);
      view.off("rotate", cameraChanged);
      view.off("pitch", cameraChanged);
      view.off("moveend", moved);
      view.off("resize", resized);
      hide();
    };
  }, [map, enabled, membershipEnabled, topOverlay]);
  return null;
}
