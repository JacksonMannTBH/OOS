"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import { useEffect, useRef } from "react";
import { watchWhileVisible } from "@/lib/device-location";

const screen = registerPlugin<{
  watchButtonTilt(options: Record<string, never>, callback: (tilt?: { horizontal: number; depth: number }) => void): Promise<string>;
  clearButtonTilt(options: { id: string }): Promise<void>;
}>("OOSScreenAwake");

export function useRideButtonTilt(enabled: boolean) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const button = buttonRef.current;
    if (!button || !enabled || Capacitor.getPlatform() !== "ios" || !Capacitor.isPluginAvailable("OOSScreenAwake")) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stopWatching: (() => void) | undefined;

    const sync = () => {
      stopWatching?.();
      stopWatching = motionPreference.matches ? undefined : watchWhileVisible(() => {
        let stopped = false;
        let watchId: string | undefined;
        const clear = (id: string) => void screen.clearButtonTilt({ id }).catch(() => undefined);

        void screen.watchButtonTilt({}, tilt => {
          if (stopped || !tilt) return;
          const { horizontal, depth } = tilt;
          if (!Number.isFinite(horizontal) || !Number.isFinite(depth)) return;
          const side = Math.max(-1, Math.min(1, horizontal * 1.8));
          const forward = Math.max(-1, Math.min(1, depth * 1.6));
          button.style.setProperty("--ss-ride-shimmer-x", `${side * 48}%`);
          button.style.setProperty("--ss-ride-shimmer-y", `${-forward * 40}%`);
          button.style.setProperty("--ss-ride-shimmer-skew", `${-12 + side * 19 + forward * 12}deg`);
        }).then(id => {
          if (stopped) clear(id);
          else watchId = id;
        }).catch(() => undefined);

        return () => {
          stopped = true;
          if (watchId) clear(watchId);
          button.style.removeProperty("--ss-ride-shimmer-x");
          button.style.removeProperty("--ss-ride-shimmer-y");
          button.style.removeProperty("--ss-ride-shimmer-skew");
        };
      }, document);
    };

    motionPreference.addEventListener("change", sync);
    sync();
    return () => {
      motionPreference.removeEventListener("change", sync);
      stopWatching?.();
    };
  }, [enabled]);

  return buttonRef;
}
