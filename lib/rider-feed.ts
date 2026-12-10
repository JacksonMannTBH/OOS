"use client";
import type { RealtimeClient } from "@supabase/realtime-js";
import { createBackendRealtimeClient } from "./backend-realtime";
import { IOS_BUILD, usesAppleBackend } from "./apple-backend";
import backend from "../mobile/backend.json";
import { ridersBackendURL } from "./rider-profile-client";
import { RiderCollection, RIDER_ICON_SET, RIDER_REFRESH_INTERVAL_MS, riderInBounds, riderTopics, type RiderBounds, type SharedRider } from "./rider-sharing";

/** Viewport-scoped subscriptions; no rider coordinates travel on aircraft topics. */
export function subscribeRiders(bounds: RiderBounds | RiderBounds[], listener: (riders: SharedRider[]) => void): () => void {
  const areas = Array.isArray(bounds) ? bounds : [bounds];
  const localArea = areas.length === 1 ? areas[0] : undefined;
  const collection = new RiderCollection();
  const aws = IOS_BUILD || usesAppleBackend();
  // A wide view uses snapshots so it cannot open hundreds of realtime rooms.
  const client = localArea ? createBackendRealtimeClient() : null;
  let disposed = false; let paused = document.visibilityState !== "visible"; let offset = 0; let inFlight = false;
  let readAgain = false;
  let channels: ReturnType<RealtimeClient["channel"]>[] = [];
  const controllers = new Set<AbortController>();
  let lastEvent = new Map<string, number>();
  let lastEmission: string | undefined;
  const emit = () => {
    const riders = collection.list(Date.now() + offset).filter(r => areas.some(area => riderInBounds(r, area)));
    const revision = riders.map(r => `${r.id}:${r.version}`).sort().join(",");
    if (revision === lastEmission) return;
    lastEmission = revision; listener(riders);
  };
  async function snapshot() {
    if (disposed || paused) return;
    if (inFlight) { readAgain=true; return; }
    inFlight = true;
    const started = Date.now(); const controller = new AbortController(); controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const settled = await Promise.allSettled(areas.map(async area => {
        const query = new URLSearchParams(Object.entries(area).map(([k, v]) => [k, String(v)]));
        if (aws) query.set("iconSet", RIDER_ICON_SET);
        const response = await fetch(`${aws ? "/api/rider-service" : ridersBackendURL}/riders?${query}`, {
          headers: aws ? {} : { apikey: backend.publishableKey }, signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) throw new Error("Rider snapshot unavailable");
        const data = await response.json() as { riders: SharedRider[]; serverTime: number };
        if (!Array.isArray(data.riders) || !Number.isFinite(data.serverTime)) throw new Error("Invalid rider snapshot");
        return { ...data, area, clockOffset: data.serverTime - Date.now() };
      }));
      if (disposed || paused || controller.signal.aborted) return;
      const snapshots = settled.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
      if (!snapshots.length) return;
      offset = Math.max(...snapshots.map(snapshot => snapshot.clockOffset));
      const riders = snapshots.flatMap(snapshot => snapshot.riders);
      const ids = new Set(riders.map(r => r.id));
      collection.removeMissing(ids, (id, rider) => (lastEvent.get(id) ?? 0) < started &&
        snapshots.some(snapshot => riderInBounds(rider, snapshot.area)));
      for (const r of riders) collection.accept({ id: r.id, version: r.version, rider: r });
      emit();
    } catch { /* Expiry still removes old positions while offline. */ }
    finally { clearTimeout(timeout); controllers.delete(controller); inFlight = false; if(readAgain){readAgain=false;void snapshot();} }
  }
  function suspend() { for (const c of channels) void client?.removeChannel(c); channels=[]; for (const c of controllers) c.abort(); lastEmission=undefined; if(!disposed)listener([]); }
  function resume() {
    if (disposed || paused || channels.length) return;
    if (!client || !localArea) { void snapshot(); return; }
    let joined = 0;
    const topics = riderTopics(localArea);
    channels = topics.map(topic => client.channel(topic, { config: { private: true } })
      .on("broadcast", { event: "rider" }, ({ payload }) => {
        if (disposed || paused) return;
        if (collection.accept(payload)) { lastEvent.set(payload.id, Date.now()); emit(); }
      }).subscribe(status => { if (status === "SUBSCRIBED" && ++joined >= topics.length) void snapshot(); }));
    void snapshot();
  }
  function visibility() { paused=document.visibilityState !== "visible"; if (paused) suspend(); else resume(); }
  function pause() { paused=true; suspend(); }
  function unpause() { paused=false; resume(); }
  document.addEventListener("visibilitychange",visibility); document.addEventListener("pause",pause); document.addEventListener("resume",unpause);
  const expiry = setInterval(() => { if (!paused) emit(); },1_000);
  // A bounded reconciliation also repairs a missed privacy-change broadcast.
  const recovery = setInterval(() => { if (!paused) void snapshot(); },aws ? RIDER_REFRESH_INTERVAL_MS : 15_000);
  resume();
  return () => { disposed=true; suspend(); clearInterval(expiry); clearInterval(recovery); document.removeEventListener("visibilitychange",visibility); document.removeEventListener("pause",pause); document.removeEventListener("resume",unpause); client?.disconnect(); lastEvent.clear(); };
}
