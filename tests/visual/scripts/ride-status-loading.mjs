// Exercises the packaged app's compact status / on-demand history contract.
// All rides, native calls and backend responses are isolated fixtures.
import assert from "node:assert/strict";
import { fixture } from "../fixtures/ride.mjs";
const { chromium, webkit } = await import(process.env.OOS_PLAYWRIGHT_MODULE ?? "@playwright/test");
const base = process.env.OOS_VISUAL_BASE_URL ?? "http://127.0.0.1:4183";
const browser = await (process.env.OOS_WEBKIT === "1" ? webkit : chromium).launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
const pending = new Set();
page.on("request", request => pending.add(request.url()));
page.on("requestfinished", request => pending.delete(request.url()));
page.on("requestfailed", request => pending.delete(request.url()));
page.on("pageerror", error => errors.push(error.message));
await fixture(page, true, 2);
await page.routeWebSocket("**/event/realtime", socket => socket.onMessage(raw => {
  const packet = JSON.parse(raw);
  if (packet.type === "connection_init") socket.send(JSON.stringify({ type: "connection_ack", connectionTimeoutMs: 300000 }));
  if (packet.type === "subscribe") socket.send(JSON.stringify({ type: "subscribe_success", id: packet.id }));
}));
await page.route("**/rider-service/riders?**", route => route.fulfill({ json: { riders: [], serverTime: Date.now() } }));
await page.addInitScript(() => {
  // Init scripts can run in either order on navigation. Extend the fixture
  // when it is assigned, including when this script runs before the base shim.
  const configure = cap => {
  const original = cap.nativePromise;
  cap.PluginHeaders.push({ name: "OOSBackend", methods: ["token", "installation"].map(name => ({ name, rtype: "promise" })) });
  const control = window.rideLoadTest = { detailFailure: false, holdDetail: false, statusSizes: [] };
  cap.nativePromise = async (name, method, args) => {
    if (name === "OOSBackend") return method === "token" ? { token: "fixture" } : { id: "fixture", token: "fixture" };
    if (name === "OOSRideRecorder" && method === "ride") {
      if (control.detailFailure) throw new Error("Fixture: ride temporarily unavailable");
      if (control.holdDetail) await new Promise(resolve => { control.releaseDetail = resolve; });
    }
    const response = await original(name, method, args);
    if (name === "OOSRideRecorder" && method === "status") {
      if ("rides" in response || response.active?.route) throw new Error("Routes leaked into status");
      control.statusSizes.push(JSON.stringify(response).length);
    }
    return response;
  };
  window.rideFixture.lifetimeStats = { rideCount: 3, topSpeedMps: 22, longestDistanceMeters: 19800, longestDurationSeconds: 3600 };
  };
  if (window.Capacitor) configure(window.Capacitor);
  else Object.defineProperty(window, "Capacitor", { configurable: true, set(value) {
    Object.defineProperty(window, "Capacitor", { value, writable: true, configurable: true });
    configure(value);
  } });
});
const calls = method => page.evaluate(method => window.rideBridgeCalls.filter(call => call.method === method), method);
const summary = () => page.getByRole("dialog", { name: "Ride summary", exact: true });
const openHistory = async () => {
  await page.getByRole("button", { name: "Recent Rides", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Recent Rides", exact: true });
  await dialog.locator(".ss-ride-history button").first().waitFor();
  return dialog;
};
const waitForRoute = async () => {
  await summary().locator(".ss-ride-route-map canvas").waitFor();
  await summary().getByRole("button", { name: "Share", exact: true }).waitFor();
};
try {
  await page.goto(`${base}/home`);
  await page.getByRole("button", { name: "Start Ride", exact: true }).waitFor();
  await page.waitForTimeout(4300);
  assert.equal((await calls("history")).length, 0, "Closed history does not fetch or poll");
  assert.equal((await calls("ride")).length, 0, "Home never fetches route geometry");
  assert((await calls("status")).length >= 3, "Controls keep receiving current compact status");

  await page.goto(`${base}/map`);
  await page.waitForTimeout(4300);
  assert.equal((await calls("history")).length, 0, "Map polls no saved history");
  assert.equal((await calls("ride")).length, 0, "Map polls no route geometry");
  assert((await calls("status")).length >= 3);

  await page.goto(`${base}/home`);
  const history = await openHistory();
  assert.equal((await calls("history")).length, 1);
  assert.equal((await calls("ride")).length, 0, "History rows need no geometry");
  await page.waitForTimeout(2300);
  assert.equal((await calls("history")).length, 1, "An open list does not poll");
  await history.locator(".ss-ride-history button").first().click();
  await waitForRoute();
  assert.deepEqual((await calls("ride")).map(call => call.id), ["one"]);
  const routeCanvas = await summary().locator(".ss-ride-route-map canvas").elementHandle();
  await page.waitForTimeout(4300);
  assert.equal((await calls("ride")).length, 1, "Summary detail is loaded once");
  assert(await routeCanvas.evaluate(canvas => canvas.isConnected), "Status ticks do not recreate the summary map");
  await summary().getByRole("button", { name: "Share", exact: true }).click();
  await page.locator(".ss-ride-share-preview img").waitFor();
  await page.keyboard.press("Escape");
  await summary().getByRole("button", { name: "Done", exact: true }).click();

  await page.goto(`${base}/home?rideSummary=two`);
  await waitForRoute();
  assert.equal((await calls("history")).length, 0, "Deep links fetch only the selected ride");
  assert.deepEqual((await calls("ride")).map(call => call.id), ["two"]);
  await summary().getByRole("button", { name: "Done", exact: true }).click();
  await page.waitForURL("**/home");

  await page.evaluate(() => { window.rideLoadTest.detailFailure = true; });
  await (await openHistory()).locator(".ss-ride-history button").first().click();
  await summary().getByRole("alert").waitFor();
  await page.evaluate(() => { window.rideLoadTest.detailFailure = false; });
  await summary().getByRole("button", { name: "Try again" }).click();
  await waitForRoute();
  await summary().getByRole("button", { name: "Done", exact: true }).click();

  await page.evaluate(() => { window.rideLoadTest.holdDetail = true; });
  const list = page.getByRole("dialog", { name: "Recent Rides", exact: true });
  await list.locator(".ss-ride-history button").first().click();
  await summary().getByText("Loading ride…", { exact: true }).waitFor();
  await summary().getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(() => { window.rideLoadTest.holdDetail = false; window.rideLoadTest.releaseDetail(); });
  await page.waitForTimeout(100);
  assert.equal(await summary().count(), 0, "Closing a pending detail request does not reopen the summary");
  await list.getByRole("button", { name: "Done", exact: true }).click();

  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  await page.getByRole("dialog", { name: "Record your ride", exact: true }).getByRole("button", { name: "Start Ride", exact: true }).click();
  await page.waitForURL("**/ride");
  await page.getByRole("button", { name: "End Ride and return to the main app" }).click();
  await page.waitForURL("**/home?rideSummary=recorded");
  await waitForRoute();
  assert.equal((await calls("finish")).length, 1);
  assert.equal((await calls("ride")).at(-1).id, "recorded", "Finish loads the saved route through the detail API");
  assert(await page.evaluate(() => window.rideLoadTest.statusSizes.every(size => size < 2048)));
  assert.deepEqual(errors, []);
  console.log("PASS compact map status, lazy history/detail, stable route map, sharing, deep links, retry, close-during-load and Start/End Ride");
} catch (error) {
  console.error("Failure at", page.url(), "page errors:", errors, "pending requests:", [...pending], "fixtures:", await page.evaluate(() => ({base:!!window.rideFixture,extension:!!window.rideLoadTest,headers:window.Capacitor?.PluginHeaders?.map(h=>h.name)})), "screen:", (await page.locator("body").innerText()).slice(0, 2500));
  throw error;
} finally { await browser.close(); }
