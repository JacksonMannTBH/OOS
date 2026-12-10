import { haversineNm } from "../../lib/geo";
import { RIDER_TTL_MS, riderInBounds, type RiderBounds, type SharedRider } from "../../lib/rider-sharing";
import routes from "./scheduled-rider-routes.json";

const pacificTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Los_Angeles",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const METERS_PER_NAUTICAL_MILE = 1852;
const METERS_PER_SECOND_PER_MPH = 1609.344 / 3600;
const AVERAGE_SPEED = 67.5 * METERS_PER_SECOND_PER_MPH;
const SPEED_SWING = 22.5 * METERS_PER_SECOND_PER_MPH;

const schedule = [
  { route: "ruston-kent", username: "WhatsRuston", icon: "radioactive", hour: 12, id: "16d1ad5b-18cd-4b82-aa92-0c6c38bfbb38" },
  { route: "edmonds-kent", username: "S1KStunt", icon: "eye", hour: 14, id: "c094c0a7-c048-4921-8da4-3d1fd5c26206" },
  { route: "gig-harbor-fife", username: "750Yana", icon: "skull", hour: 16, id: "f58fa104-0c93-4c22-a6bc-54a62dd476f4" },
  { route: "olympia-tacoma", username: "SUSCBR", icon: "crown", hour: 17, id: "014fcea6-6c45-414a-aeb1-5bf14b72fd50" },
  { route: "edmonds-kent", username: "RainCityR6", icon: "gem-stone", hour: 7, id: "9fc82f72-d150-41d8-8ff9-2bfad22a48d1" },
  { route: "gig-harbor-fife", username: "NarrowsNinja", icon: "black-joker-cards", hour: 8, id: "3d913533-37c5-4ee1-bbaa-718f039a9b90" },
  { route: "ruston-kent", username: "SoundSide600", icon: "cat-face", hour: 9, id: "d356358e-b465-4df6-98e3-814a300f5f7e" },
  { route: "olympia-tacoma", username: "PNWGixxer", icon: "game-die", hour: 10, id: "8347544d-2f46-4de2-9eb4-0dbc4332de2e" },
  { route: "edmonds-kent", username: "FerryFZ", icon: "cherries-filled", hour: 11, id: "8f8bd8b9-8a06-4720-ad0b-e53c06879f54" },
  { route: "olympia-tacoma", username: "TacomaTriple", icon: "broken-heart-filled", hour: 13, id: "5518cfd3-3ff0-4aec-8e41-8456d810be9e" },
  { route: "gig-harbor-fife", username: "SouthSoundZ", icon: "cherry-blossom", hour: 15, id: "de60f445-2a47-4189-beb7-60d32dd039e5" },
  { route: "edmonds-kent", username: "CascadeCBR", icon: "slightly-smiling-face", hour: 18, id: "37acdd5d-8954-47d3-8249-6d2198bdbd45" },
  { route: "gig-harbor-fife", username: "Fogline750", icon: "ghost", hour: 19, id: "5576a05a-3ef5-42d4-940d-79a99dc556b7" },
  { route: "ruston-kent", username: "RustBeltR1", icon: "strawberry", hour: 20, id: "410dfe22-af66-479e-9dc0-023f7acf626a" },
] as const;

const rides = schedule.map(rider => {
  const points = routes[rider.route].map(([lon, lat]) => ({ lon: lon!, lat: lat! }));
  let distance = 0;
  const segments = points.slice(1).map((to, index) => {
    const from = points[index]!;
    const length = haversineNm(from.lat, from.lon, to.lat, to.lon) * METERS_PER_NAUTICAL_MILE;
    const start = distance;
    distance += length;
    return { from, to, start, length };
  });
  const duration = distance / AVERAGE_SPEED;
  const cycles = Math.max(1, Math.round(duration / 180));
  return { ...rider, segments, duration, angularSpeed: 2 * Math.PI * cycles / duration };
});

function scheduledRiders(now: number, bounds: RiderBounds): SharedRider[] {
  const [hour, minute, second] = pacificTime.format(now).split(":").map(Number);
  const secondsToday = hour! * 3600 + minute! * 60 + second! + (now % 1000) / 1000;
  const visible: SharedRider[] = [];

  for (const ride of rides) {
    // All runs are short afternoon rides, so DST transitions never occur within a run.
    const durationSeconds = secondsToday - ride.hour * 3600;
    if (durationSeconds < 0 || durationSeconds >= ride.duration) continue;

    const angle = ride.angularSpeed * durationSeconds;
    const speedMps = AVERAGE_SPEED + SPEED_SWING * Math.sin(angle);
    // Integrate the speed curve so the distance traveled tracks the displayed speed.
    const distanceMeters = AVERAGE_SPEED * durationSeconds + SPEED_SWING * (1 - Math.cos(angle)) / ride.angularSpeed;
    const segment = ride.segments.find(part => distanceMeters < part.start + part.length) ?? ride.segments.at(-1)!;
    const fraction = Math.min(1, (distanceMeters - segment.start) / segment.length);
    const rider: SharedRider & { simulated: true } = {
      id: ride.id,
      username: ride.username,
      icon: ride.icon,
      lat: segment.from.lat + (segment.to.lat - segment.from.lat) * fraction,
      lon: segment.from.lon + (segment.to.lon - segment.from.lon) * fraction,
      speedMps,
      durationSeconds,
      distanceMeters,
      capturedAt: now,
      expiresAt: now + Math.min(RIDER_TTL_MS, Math.ceil((ride.duration - durationSeconds) * 1000)),
      version: now,
      simulated: true,
    };
    if (riderInBounds(rider, bounds)) visible.push(rider);
  }
  return visible;
}

type Rpc = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

/** Add scheduled positions only to the AWS map read, without creating profile or presence rows. */
export function withScheduledRiders(rpc: Rpc): Rpc {
  return async (name, args) => {
    const snapshot = await rpc(name, args);
    if (name !== "oos_rider_read" || !Array.isArray(snapshot.riders) || typeof snapshot.serverTime !== "number" || !Number.isFinite(snapshot.serverTime)) return snapshot;
    const simulated = scheduledRiders(Math.floor(snapshot.serverTime), args.p_bounds as RiderBounds);
    return simulated.length ? { ...snapshot, riders: [...snapshot.riders, ...simulated] } : snapshot;
  };
}
