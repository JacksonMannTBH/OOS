import assert from "node:assert/strict";
import { test } from "node:test";

test("Elite welcome persistence survives preference resets and late reads cannot reopen it", async () => {
  Object.defineProperty(globalThis, "CapacitorCustomPlatform", { configurable: true, value: { name: "ios" } });
  const native = new Map<string, string>();
  const browser = new Map<string, string>();
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
    getItem: (key: string) => browser.get(key) ?? null,
    setItem: (key: string, value: string) => browser.set(key, value),
    removeItem: (key: string) => browser.delete(key),
  } } });
  let delayRead = false;
  let failWrite = false;
  let pending: ((value: { value: null }) => void) | undefined;
  const { registerPlugin } = await import("@capacitor/core");
  registerPlugin("Preferences", { ios: {
    get: async ({ key }: { key: string }) => delayRead
      ? new Promise<{ value: null }>(resolve => { pending = resolve; })
      : { value: native.get(key) ?? null },
    set: async ({ key, value }: { key: string; value: string }) => {
      if (failWrite) throw new Error("Storage unavailable");
      native.set(key, value);
    },
  } });
  const welcome = await import("./elite-welcome");
  assert.equal(await welcome.hasSeenEliteWelcome(), false);
  delayRead = true;
  const olderRead = welcome.hasSeenEliteWelcome();
  // The native bridge resolves asynchronously; wait until the delayed get begins.
  while (!pending) await new Promise(resolve => setImmediate(resolve));
  await welcome.markEliteWelcomeSeen();
  pending({ value: null });
  assert.equal(await olderRead, true, "A manual presentation wins over an earlier unread marker");
  delayRead = false;
  assert.equal(native.get(welcome.ELITE_WELCOME_SEEN_KEY), "1");
  const { initializeDevicePreferences, resetDevicePreferences } = await import("./device-preferences");
  await initializeDevicePreferences();
  await resetDevicePreferences();
  assert.equal(native.get(welcome.ELITE_WELCOME_SEEN_KEY), "1", "Reset preferences is not a new installation");
  browser.clear();
  assert.equal(native.get(welcome.ELITE_WELCOME_SEEN_KEY), "1", "Clearing the web cache does not erase native history");
  failWrite = true;
  await assert.rejects(welcome.markEliteWelcomeSeen(), /Storage unavailable/);
  assert.equal(await welcome.hasSeenEliteWelcome(), true, "A save failure cannot cause repeated prompts within this session");
});
