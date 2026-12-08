import assert from "node:assert/strict";
import test from "node:test";
import { rideShareFilename } from "./ride-share-card";

test("share filenames use the ride date without including identifiers", () => {
  const ride = { id: "../../private", startedAt: Date.UTC(2026, 11, 4, 20) };
  assert.equal(rideShareFilename(ride), "oos-ride-2026-12-04.png");
  assert.equal(rideShareFilename({ ...ride, startedAt: NaN }), "oos-ride-summary.png");
});
