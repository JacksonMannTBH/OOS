import assert from "node:assert/strict";
import { test } from "node:test";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { MODE_ACCENTS } from "./color-mode-palette";

test("saved Elite road colors apply while map tiles are still loading", async () => {
  const browser = new EventTarget();
  Object.defineProperty(globalThis, "window", { configurable: true, value: browser });
  Object.defineProperty(globalThis, "CapacitorCustomPlatform", { configurable: true, value: { name: "ios" } });
  const { registerPlugin } = await import("@capacitor/core");
  let elite = false;
  registerPlugin("OOSPro", { ios: { status: async () => ({ elite, pro: elite }) } });
  registerPlugin("Preferences", { ios: { get: async () => ({ value: JSON.stringify({ oos_color_mode: "red" }) }) } });
  const { refreshPro } = await import("./pro-access");
  const { initializeDevicePreferences } = await import("./device-preferences");
  const { readColorMode } = await import("./color-mode");
  const { setMapDisplayStyle } = await import("./map-display-style");
  await initializeDevicePreferences();

  let style: StyleSpecification | undefined;
  let roadColor: string | undefined;
  const map = {
    on() {},
    off() {},
    isStyleLoaded: () => false,
    getStyle: () => style,
    getPaintProperty: () => roadColor,
    setPaintProperty: (_layer: string, _property: string, value: string) => { roadColor = value; },
    setStyle: (_url: string, options: { transformStyle: (previous: undefined, style: StyleSpecification) => StyleSpecification }) => {
      style = options.transformStyle(undefined, { version: 8, sources: {}, layers: [
        { id: "highway", type: "line", source: "roads" },
      ] });
      roadColor = (style.layers[0]!.paint as { "line-color": string })["line-color"];
    },
  } as unknown as MapLibreMap;
  const cleanup = setMapDisplayStyle(map);
  try {
    assert.equal(roadColor, "#f6c431");
    elite = true;
    await refreshPro();
    assert.equal(readColorMode(), "red");
    assert.equal(roadColor, `rgba(${MODE_ACCENTS.red.join(",")},1)`);

    elite = false;
    await refreshPro();
    assert.equal(roadColor, "#f6c431");
  } finally {
    cleanup();
  }
});
