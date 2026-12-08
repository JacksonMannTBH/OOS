import type { RecordedRide } from "./ride-recording";

const RIDE_SHARE_SIZE = { width: 1080, height: 1920 };

export function rideShareFilename(ride: Pick<RecordedRide, "startedAt">): string {
  const date = new Date(ride.startedAt);
  return `oos-ride-${Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "summary"}.png`;
}

function waitForRoute(summary: HTMLElement, signal: AbortSignal): Promise<void> {
  const route = summary.querySelector<HTMLElement>(".ss-ride-route-map");
  if (!route || route.dataset.ready === "true" || signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    function finish() {
      clearTimeout(timeout);
      observer.disconnect();
      signal.removeEventListener("abort", finish);
      resolve();
    }

    // Capture the route map even if some of its network tiles are slow.
    const timeout = window.setTimeout(finish, 4000);
    const observer = new MutationObserver(() => {
      if (route?.dataset.ready === "true") finish();
    });
    observer.observe(route, { attributes: true, attributeFilter: ["data-ready"] });
    signal.addEventListener("abort", finish, { once: true });
  });
}

export async function renderRideShareImage(summary: HTMLElement, signal: AbortSignal): Promise<Blob> {
  const [{ default: html2canvas }] = await Promise.all([
    import("html2canvas"),
    document.fonts.ready,
    waitForRoute(summary, signal),
  ]);
  signal.throwIfAborted();

  const { width, height } = RIDE_SHARE_SIZE;
  const { width: summaryWidth, height: summaryHeight } = summary.getBoundingClientRect();
  const scale = Math.min(width / summaryWidth, height / summaryHeight);
  const snapshot = await html2canvas(summary, {
    scale,
    logging: false,
    backgroundColor: null,
    ignoreElements: element => element.parentElement === document.body && element !== summary,
  });
  signal.throwIfAborted();

  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width, height });
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the share image.");
  context.fillStyle = getComputedStyle(summary).backgroundColor;
  context.fillRect(0, 0, width, height);
  context.drawImage(snapshot, Math.round((width - snapshot.width) / 2), Math.round((height - snapshot.height) / 2));

  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error("Could not create the share image."));
  }, "image/png"));
}
