import { DINKIE_RIDER_ICONS } from "./elite-rider-icons";

export type RiderPreferences = { username: string; icon: string; visible: boolean; shareSpeed: boolean };
export type RiderProfile = RiderPreferences & { id: string; elite: boolean; eliteUntil: number | null; activeSession: string | null };
export type SharedRider = {
  id: string; username: string; icon: string; lat: number; lon: number;
  speedMps?: number; heading?: number; capturedAt: number; expiresAt: number; version: number;
  distanceMeters?: number; durationSeconds?: number;
};
export type RiderEvent = { id: string; version: number; rider?: SharedRider };
export type RiderBounds = { west: number; south: number; east: number; north: number };
export const RIDER_TTL_MS = 45_000;
export const RIDER_REFRESH_INTERVAL_MS = 10_000;
export const RIDER_ICON_SET = "3";
// Show other riders only on area-level maps, never at close street zooms.
// This is a display cutoff; the shared coordinates themselves are not blurred.
export const RIDER_MIN_MAP_ZOOM = 5;
export const RIDER_MAX_MAP_ZOOM = 11;
export const RIDER_PREFERENCES_KEY = "oos_elite_ui_preferences";
export const RIDER_PROFILE_CHANGED = "oos:rider-profile";
export const validRiderIcon = (value: unknown): value is string => typeof value === "string" && DINKIE_RIDER_ICONS.some(icon => icon.id === value);
export const validRiderUsername = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9_]{1,20}$/.test(value);
export const riderTopic = (lat: number, lon: number) => `oos-riders:${Math.min(89, Math.floor((lat + 90) / 2))}:${Math.min(179, Math.floor((lon + 180) / 2))}`;
export function riderTopics(bounds: RiderBounds): string[] {
  const topics: string[] = [];
  for (let y = Math.floor((bounds.south + 90) / 2); y <= Math.min(89, Math.floor((bounds.north + 90) / 2)); y++) {
    for (let x = Math.floor((bounds.west + 180) / 2); x <= Math.min(179, Math.floor((bounds.east + 180) / 2)); x++) topics.push(`oos-riders:${y}:${x}`);
  }
  return topics;
}
export function validRiderBounds(b: RiderBounds): boolean {
  return Object.values(b).every(Number.isFinite) && b.west >= -180 && b.east <= 180 && b.south >= -90 && b.north <= 90 && b.east > b.west && b.north > b.south && b.east - b.west <= 8.001 && b.north - b.south <= 8.001;
}

export function riderInBounds(r: SharedRider, b: RiderBounds): boolean {
  return r.lon >= b.west && r.lon <= b.east && r.lat >= b.south && r.lat <= b.north;
}

/** Split wide viewports into requests that fit the server's eight-degree limit. */
export function riderViewportBounds(view: RiderBounds, center: { lng: number; lat: number }): RiderBounds[] {
  if (![...Object.values(view), center.lng, center.lat].every(Number.isFinite)) return [];
  // Quantize the padded viewport so small GPS-follow movements can reuse it.
  const pad = .05;
  const roundDown = (n: number) => Math.floor(n * 10) / 10;
  const roundUp = (n: number) => Math.ceil(n * 10) / 10;
  // Bound the maximum interest area on unusually large displays.
  const west = roundDown(Math.max(view.west - pad, center.lng - 16));
  const east = roundUp(Math.min(view.east + pad, center.lng + 16));
  const south = Math.max(-90, roundDown(Math.max(view.south - pad, center.lat - 12)));
  const north = Math.min(90, roundUp(Math.min(view.north + pad, center.lat + 12)));
  const bounds: RiderBounds[] = [];
  for (let x = west; x < east;) {
    const world = Math.floor((x + 180) / 360);
    const nextX = Math.min(east, 180 + world * 360, x + 8);
    for (let y = south; y < north;) {
      const nextY = Math.min(north, y + 8);
      const tile = { west: x - world * 360, east: nextX - world * 360, south: y, north: nextY };
      if (validRiderBounds(tile)) bounds.push(tile);
      y = nextY;
    }
    x = nextX;
  }
  return bounds;
}
export function isSharedRider(value: unknown): value is SharedRider {
  if (!value || typeof value !== "object") return false;
  const r = value as SharedRider;
  return typeof r.id === "string" && /^[a-f0-9-]{36}$/.test(r.id) && validRiderUsername(r.username) && validRiderIcon(r.icon) &&
    Number.isFinite(r.lat) && r.lat >= -90 && r.lat <= 90 && Number.isFinite(r.lon) && r.lon >= -180 && r.lon <= 180 &&
    Number.isSafeInteger(r.version) && Number.isFinite(r.capturedAt) && Number.isFinite(r.expiresAt) && r.expiresAt > r.capturedAt && r.expiresAt - r.capturedAt <= RIDER_TTL_MS + 5_000 &&
    (r.speedMps === undefined || Number.isFinite(r.speedMps) && r.speedMps >= 0 && r.speedMps <= 150) &&
    (r.heading === undefined || Number.isFinite(r.heading) && r.heading >= 0 && r.heading < 360) &&
    (r.distanceMeters === undefined || Number.isFinite(r.distanceMeters) && r.distanceMeters >= 0 && r.distanceMeters <= 100_000_000) &&
    (r.durationSeconds === undefined || Number.isFinite(r.durationSeconds) && r.durationSeconds >= 0 && r.durationSeconds <= 31_536_000);
}

/** Tombstones prevent a delayed heartbeat or snapshot from restoring a hidden rider. */
export class RiderCollection {
  private values = new Map<string, SharedRider>();
  private versions = new Map<string, number>();
  accept(value: unknown): boolean {
    if (!value || typeof value !== "object") return false;
    const event = value as RiderEvent;
    if (typeof event.id !== "string" || !Number.isSafeInteger(event.version) || (this.versions.get(event.id) ?? -1) >= event.version) return false;
    if (event.rider && (!isSharedRider(event.rider) || event.rider.id !== event.id || event.rider.version !== event.version)) return false;
    this.versions.set(event.id, event.version);
    if (event.rider) this.values.set(event.id, event.rider); else this.values.delete(event.id);
    return true;
  }
  list(now = Date.now()): SharedRider[] { return [...this.values.values()].filter(r => r.expiresAt > now); }
  removeMissing(ids: Set<string>, canRemove: (id: string, rider: SharedRider) => boolean) {
    for (const [id, rider] of this.values) if (!ids.has(id) && canRemove(id, rider)) this.values.delete(id);
  }
}
