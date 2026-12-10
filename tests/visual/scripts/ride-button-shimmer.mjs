import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { webkit } = await import(process.env.OOS_PLAYWRIGHT_MODULE ?? "@playwright/test");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const { outputFiles } = await build({
  bundle: true, write: false, platform: "browser", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' }, alias: { "@": root },
  stdin: { resolveDir: root, loader: "tsx", contents: `
    async function mount() {
      window.CapacitorCustomPlatform = { name: "ios" };
      const { registerPlugin } = await import("@capacitor/core");
      const fixture = window.buttonTilt = { starts: 0, cleared: [], emit: null };
      registerPlugin("OOSScreenAwake", { ios: {
        watchButtonTilt: async (_, callback) => {
          fixture.emit = callback;
          return String(++fixture.starts);
        },
        clearButtonTilt: async ({ id }) => { fixture.cleared.push(id); },
      } });
      const { createRoot } = await import("react-dom/client");
      const { useRideButtonTilt } = await import("./lib/hooks/useRideButtonTilt");
      function Button() {
        const ref = useRideButtonTilt(true);
        return <button ref={ref} className="ss-start-ride-button" data-shine="true"
          style={{ width: 320, height: 62, background: "#e53935", borderRadius: 18 }}><span>Start Ride</span></button>;
      }
      createRoot(document.getElementById("root")).render(<Button />);
    }
    mount();
  ` },
});
const browser = await webkit.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
  await page.setContent('<div id="root"></div>');
  await page.addStyleTag({ content: await readFile(new URL("../../../app/globals.css", import.meta.url), "utf8") });
  await page.addScriptTag({ content: outputFiles[0].text });
  const button = page.getByRole("button", { name: "Start Ride" });
  await page.waitForFunction(() => window.buttonTilt?.starts === 1);

  const tilt = (horizontal, depth) => page.evaluate((tilt) => window.buttonTilt.emit(tilt), { horizontal, depth });
  const reflectionReaches = (x, y) => page.waitForFunction(([x, y]) => {
    const { transform, width, height } = getComputedStyle(document.querySelector("button"), "::after");
    const matrix = new DOMMatrixReadOnly(transform);
    return Math.abs(matrix.m41 - parseFloat(width) * x) < 1 && Math.abs(matrix.m42 - parseFloat(height) * y) < 1;
  }, [x, y]);

  await tilt(0.8, 0);
  await reflectionReaches(0.48, 0);
  await tilt(0, 0.7);
  await reflectionReaches(0, -0.4);
  await tilt(0, -0.7);
  await reflectionReaches(0, 0.4);
  await tilt(-0.8, 0.7);
  await reflectionReaches(-0.48, -0.4);

  await page.evaluate(() => document.dispatchEvent(new Event("pause")));
  await page.waitForFunction(() => window.buttonTilt.cleared.includes("1"));
  await tilt(0.8, 0.7);
  assert.equal(await button.evaluate(el => el.style.getPropertyValue("--ss-ride-shimmer-y")), "");
  await page.evaluate(() => document.dispatchEvent(new Event("resume")));
  await page.waitForFunction(() => window.buttonTilt.starts === 2);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => window.buttonTilt.cleared.includes("2"));
  assert.equal(await button.evaluate(el => getComputedStyle(el, "::after").display), "none");
  console.log("PASS Start Ride shimmer travels both axes and clears on pause and Reduce Motion");
} finally {
  await browser.close();
}
