import assert from "node:assert/strict";
import test from "node:test";
import { createRidersHandler } from "../src/riders-handler";
import { isSharedRider, type SharedRider } from "../../lib/rider-sharing";
import { withScheduledRiders } from "./scheduled-riders";
import routes from "./scheduled-rider-routes.json";

const bounds = { west: -123, south: 47, east: -122, north: 48 };
const existing = { id: "73f7f115-4f11-4948-b867-0a75e5ecea83", username: "ExistingRider" };
const rows = [
  { user: "WhatsRuston", hour: 12, route: routes["ruston-kent"], endAfter: 30 * 60 },
  { user: "S1KStunt", hour: 14, route: routes["edmonds-kent"], endAfter: 33 * 60 },
  { user: "750Yana", hour: 16, route: routes["gig-harbor-fife"], endAfter: 15 * 60 },
  { user: "SUSCBR", hour: 17, route: routes["olympia-tacoma"], endAfter: 28 * 60 },
  { user: "RainCityR6", hour: 7, route: routes["edmonds-kent"], endAfter: 33 * 60 },
  { user: "NarrowsNinja", hour: 8, route: routes["gig-harbor-fife"], endAfter: 15 * 60 },
  { user: "SoundSide600", hour: 9, route: routes["ruston-kent"], endAfter: 30 * 60 },
  { user: "PNWGixxer", hour: 10, route: routes["olympia-tacoma"], endAfter: 28 * 60 },
  { user: "FerryFZ", hour: 11, route: routes["edmonds-kent"], endAfter: 33 * 60 },
  { user: "TacomaTriple", hour: 13, route: routes["olympia-tacoma"], endAfter: 28 * 60 },
  { user: "SouthSoundZ", hour: 15, route: routes["gig-harbor-fife"], endAfter: 15 * 60 },
  { user: "CascadeCBR", hour: 18, route: routes["edmonds-kent"], endAfter: 33 * 60 },
  { user: "Fogline750", hour: 19, route: routes["gig-harbor-fife"], endAfter: 15 * 60 },
  { user: "RustBeltR1", hour: 20, route: routes["ruston-kent"], endAfter: 30 * 60 },
];
const winterMidnight = Date.parse("2026-12-09T08:00Z");
const summerMidnight = Date.parse("2026-07-09T07:00Z");
const hourMs = 3_600_000;

test("the map API starts one ride per day at the same local hour in winter and summer", async () => {
  let serverTime = 0;
  const handler = createRidersHandler(() => undefined,
    withScheduledRiders(async () => ({ riders: [existing], serverTime })),
    async () => {}, Date.now, () => true);
  const read = async (time: number, area = bounds) => {
    serverTime = time;
    const query = new URLSearchParams(Object.entries(area).map(([name, value]) => [name, String(value)]));
    const response = await handler(new Request("https://test.invalid/oos-riders/riders?" + query));
    assert.equal(response.status, 200);
    const snapshot = await response.json();
    assert.deepEqual(snapshot.riders.shift(), existing);
    return snapshot.riders as (SharedRider & { simulated: true })[];
  };

  const ids = new Set<string>();
  const icons = new Set<string>();
  for (const ride of rows) {
    for (const midnight of [winterMidnight, summerMidnight]) {
      const start = midnight + ride.hour * hourMs;
      assert.deepEqual(await read(start - 1), []);
      const [first, ...unexpected] = await read(start);
      assert.equal(unexpected.length, 0);
      assert(first && isSharedRider(first));
      assert.equal(first.username, ride.user);
      if (midnight === winterMidnight) {
        assert(!ids.has(first.id) && !icons.has(first.icon), "each rider has a distinct ID and icon");
        ids.add(first.id);
        icons.add(first.icon);
      }
      assert.equal(first.simulated, true);
      assert.deepEqual([first.lon, first.lat], ride.route[0]);
      assert.equal(first.distanceMeters, 0);
      const [moving] = await read(start + 45_000);
      assert(moving && isSharedRider(moving));
      assert.equal(moving.id, first.id);
      assert(moving.version > first.version);
      assert(moving.distanceMeters! > first.distanceMeters!);
      assert.notEqual(moving.speedMps, first.speedMps);
      assert.deepEqual(await read(start + ride.endAfter * 1000), []);
      assert.deepEqual(await read(start + 45 * 60_000), []);
      assert.equal((await read(start + 86_400_000))[0]?.id, first.id);
      assert.deepEqual(await read(start, { ...bounds, west: -121, east: -120 }), []);
    }
  }
});

test("reported speed moves the riders and stays between 45 and 90 mph until arrival", async () => {
  let serverTime = 0;
  const rpc = withScheduledRiders(async () => ({ riders: [], serverTime }));
  for (const ride of rows) {
    const start = winterMidnight + ride.hour * hourMs;
    let min = Infinity;
    let max = -Infinity;
    let previous: SharedRider | undefined;
    for (let seconds = 0; seconds < ride.endAfter; seconds++) {
      serverTime = start + seconds * 1000;
      const { riders } = await rpc("oos_rider_read", { p_bounds: bounds }) as { riders: SharedRider[] };
      const current = riders[0];
      if (!current) break;
      assert(isSharedRider(current));
      const speed = current.speedMps! * 3600 / 1609.344;
      assert(speed >= 45 - 1e-9 && speed <= 90 + 1e-9);
      min = Math.min(min, speed);
      max = Math.max(max, speed);
      if (previous) {
        const distance = current.distanceMeters! - previous.distanceMeters!;
        assert(Math.abs(distance - (current.speedMps! + previous.speedMps!) / 2) < .01);
      }
      previous = current;
    }
    assert(min < 45.01 && max > 89.99);
    const [lon, lat] = ride.route.at(-1)!;
    assert(previous && Math.hypot(previous.lon - lon!, previous.lat - lat!) < .0006);
    assert(previous.expiresAt <= serverTime);
  }
});
