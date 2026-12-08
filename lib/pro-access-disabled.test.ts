import assert from "node:assert/strict";
import { test } from "node:test";
import { proSnapshot, refreshPro, requirePro } from "./pro-access";

test("a missing membership bridge preserves core features but cannot unlock Elite settings", async () => {
  assert.equal(proSnapshot().enabled, false);
  const status = await refreshPro();
  assert.equal(status.enabled, false);
  assert.equal(status.development, false);
  for (const feature of ["ride", "stats", "live", "notifications", "paths"] as const) {
    assert.equal(await requirePro(feature), true);
  }
  for (const feature of ["elite", "nationwide", "color-mode", "distance-colors"] as const) {
    assert.equal(await requirePro(feature), false);
  }
});
