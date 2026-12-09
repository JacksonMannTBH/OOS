"use client";
import { useEffect, useState } from "react";
import { APP_INTRO_CHANGED, hasSeenAppIntro, isAppIntroActive } from "../app-intro";

export function useAppIntroComplete() {
  const [complete, setComplete] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let revision = 0;
    const update = async () => {
      const request = ++revision;
      try {
        const seen = await hasSeenAppIntro();
        if (!cancelled && request === revision) setComplete(seen && !isAppIntroActive());
      } catch { /* Keep automatic promotions quiet if installation storage is unavailable. */ }
    };
    window.addEventListener(APP_INTRO_CHANGED, update);
    void update();
    return () => { cancelled = true; window.removeEventListener(APP_INTRO_CHANGED, update); };
  }, []);
  return complete;
}
