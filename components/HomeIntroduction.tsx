"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { hasSeenAppIntro, markAppIntroSeen, setAppIntroActive } from "@/lib/app-intro";
import { introCardPosition, type IntroRect } from "@/lib/app-intro-layout";

const steps = [
  { selector: ".ss-home-map-preview", title: "Explore your map", text: "See nearby tracked aircraft and your position. Tap the expand icon to open the full map." },
  { selector: ".ss-home-actions .ss-start-ride-button", title: "Start a ride", text: "Tap Start Ride to record your route, distance, speed and riding time. Finish your ride to save a summary." },
  { selector: ".ss-home .ss-recent-rides-button", title: "Your ride summaries", text: "The route icon opens Recent Rides. Review your saved routes and stats, or share a ride summary image." },
  { selector: '.ss-home [aria-label="Live Tracking"] > button', title: "Start Live Tracking", text: "Keep nearby-aircraft distances on your Lock Screen while you use other apps or lock your phone. Stop Live Tracking when you’re done.", unavailable: "On supported iPhones, Start Live Tracking keeps nearby-aircraft distances on your Lock Screen. When available, you’ll find it at the top left of Home." },
  { selector: '.ss-home a[aria-label="Settings"]', title: "Make it yours", text: "Open Settings to choose your state, manage notifications and customize your ride display. You can replay this introduction there, too." },
];

export function HomeIntroduction() {
  const search = useSearchParams();
  const router = useRouter();
  const replay = search.get("intro") === "1";
  const hasSummary = search.has("rideSummary");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (hasSummary && !replay) return;
    let cancelled = false;
    let observer: MutationObserver | undefined;
    const showWhenReady = () => {
      if (cancelled || document.visibilityState !== "visible" || document.querySelector('dialog[open]')) return;
      observer?.disconnect();
      document.removeEventListener("visibilitychange", showWhenReady);
      setOpen(true);
    };
    void hasSeenAppIntro().catch(() => false).then(seen => {
      if (cancelled || (seen && !replay)) return;
      observer = new MutationObserver(showWhenReady);
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
      document.addEventListener("visibilitychange", showWhenReady);
      showWhenReady();
    });
    return () => { cancelled = true; observer?.disconnect(); document.removeEventListener("visibilitychange", showWhenReady); };
  }, [replay, hasSummary]);

  function finish() {
    void markAppIntroSeen().catch(() => { /* Dismissal still holds for this session. */ });
    setOpen(false);
    if (replay) {
      const remaining = new URLSearchParams(search.toString()); remaining.delete("intro");
      router.replace(`/home${remaining.size ? `?${remaining}` : ""}`, { scroll: false });
    }
  }
  return open ? <IntroSpotlight onClose={finish} /> : null;
}

function IntroSpotlight({ onClose }: { onClose: () => void }) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex]!;
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [target, setTarget] = useState<IntroRect | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const titleId = useId(), textId = useId();

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAppIntroActive(true);
    modal.showModal();
    return () => {
      modal.close();
      setAppIntroActive(false);
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const modal = dialog.current!, panel = card.current!;
    let frame = 0;
    const measure = () => {
      const element = document.querySelector<HTMLElement>(step.selector);
      const box = element?.getBoundingClientRect();
      const style = getComputedStyle(modal);
      const top = parseFloat(style.paddingTop), bottom = parseFloat(style.paddingBottom);
      const left = parseFloat(style.paddingLeft), right = parseFloat(style.paddingRight);
      const viewport = { left, top, width: modal.clientWidth - left - right, height: modal.clientHeight - top - bottom };
      const visibleRect = (bounds: DOMRect | undefined): IntroRect | null => {
        if (!bounds) return null;
        const x = Math.max(2, bounds.left - 5), y = Math.max(2, bounds.top - 5);
        const right = Math.min(modal.clientWidth - 2, bounds.right + 5);
        const bottom = Math.min(modal.clientHeight - 2, bounds.bottom + 5);
        return right > x && bottom > y ? { left: x, top: y, width: right - x, height: bottom - y } : null;
      };
      let rect = visibleRect(box);
      const size = { width: panel.offsetWidth, height: panel.offsetHeight };
      let next = introCardPosition(rect, size, viewport);
      // On compact screens, spotlight the map's expand control if there isn't
      // room to explain the entire map without covering it.
      if (stepIndex === 0 && rect && next.left < rect.left + rect.width && next.left + size.width > rect.left &&
        next.top < rect.top + rect.height && next.top + size.height > rect.top) {
        rect = visibleRect(element?.querySelector('a[aria-label="View Map"]')?.getBoundingClientRect());
        next = introCardPosition(rect, size, viewport);
      }
      setTarget(current => JSON.stringify(current) === JSON.stringify(rect) ? current : rect);
      setPosition(current => current?.left === next.left && current?.top === next.top ? current : next);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const element = document.querySelector<HTMLElement>(step.selector);
    element?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    const resize = new ResizeObserver(schedule);
    resize.observe(panel); resize.observe(modal); if (element) resize.observe(element);
    // Live Tracking can arrive after the initial native status response.
    const changes = new MutationObserver(schedule);
    const home = document.querySelector(".ss-home");
    if (home) changes.observe(home, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    measure(); heading.current?.focus({ preventScroll: true });
    return () => { cancelAnimationFrame(frame); resize.disconnect(); changes.disconnect(); window.removeEventListener("resize", schedule); window.removeEventListener("scroll", schedule, true); };
  }, [step, stepIndex]);

  return createPortal(<dialog ref={dialog} className="ss-home-intro" aria-labelledby={titleId} aria-describedby={textId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    {target ? <div className="ss-home-intro-spotlight" aria-hidden="true" style={target} /> : <div className="ss-home-intro-shade" aria-hidden="true" />}
    <div ref={card} className="ss-home-intro-card" style={{ left: position?.left ?? 12, top: position?.top ?? 12, visibility: position ? "visible" : "hidden" }}>
      <div className="ss-home-intro-top"><span>Welcome to Out Of Sight</span><button type="button" onClick={onClose}>Skip</button></div>
      <p className="ss-home-intro-progress" aria-label={`Step ${stepIndex + 1} of ${steps.length}`}>{steps.map((item, index) => <span key={item.title} data-current={index === stepIndex ? "true" : undefined} aria-hidden="true" />)}<span className="ss-home-intro-count" aria-hidden="true">{stepIndex + 1} / {steps.length}</span></p>
      <h2 ref={heading} id={titleId} tabIndex={-1}>{step.title}</h2>
      <p id={textId}>{!target && step.unavailable ? step.unavailable : step.text}</p>
      <div className="ss-home-intro-actions">
        <button type="button" className="ss-ride-secondary" disabled={stepIndex === 0} onClick={() => setStepIndex(value => value - 1)}>Back</button>
        <button type="button" className="ss-ride-primary" onClick={() => stepIndex === steps.length - 1 ? onClose() : setStepIndex(value => value + 1)}>{stepIndex === steps.length - 1 ? "Get started" : "Next"}</button>
      </div>
    </div>
  </dialog>, document.body);
}
