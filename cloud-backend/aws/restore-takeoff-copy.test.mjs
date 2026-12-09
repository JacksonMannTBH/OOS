import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { restoreTakeoffCopy } from "./restore-takeoff-copy.mjs";

// OOS_DELIVERY_BUNDLE also runs these regressions against the downloaded live
// artifact before deployment, rather than only the checked-in delivery fixture.
const original = readFileSync(process.env.OOS_DELIVERY_BUNDLE ??
  new URL("./fixtures/delivery-before-takeoff-copy.cjs", import.meta.url), "utf8");
const patched = restoreTakeoffCopy(original);
const start = patched.indexOf("// OOS shared takeoff notification copy");
const end = patched.indexOf("// api.mjs", start);
const deliverySource = patched.slice(start, end < 0 ? undefined : end);

async function deliver(overrides = {}, result = "sent") {
  const sent = [], writes = [];
  const row = {
    status: "pending", endpoint_id: "fake-endpoint", endpoint: "fake-token",
    transport: "fcm", enabled: true, preference: "WA", state_code: "WA",
    exclusions: {}, occurred_at: new Date().toISOString(),
    payload: { tail: "NTEST", model: "Cessna 182T" }, ...overrides,
  };
  const fn = runInNewContext(`${deliverySource}\ndeliver`, {
    one: async () => row, Date,
  });
  const tx = { query: async (sql, params) => { writes.push({ sql, params }); } };
  await fn({ transaction: callback => callback(tx) }, "fake-delivery", async (token, alert) => {
    sent.push({ token, ...alert });
    return result;
  });
  return JSON.parse(JSON.stringify({ sent, writes }));
}

test("AWS delivery restores previous plane and helicopter titles and preserves navigation", async () => {
  for (const [model, title] of [
    ["Cessna 182T Skylane", "Plane Above"],
    ["Pilatus PC-12", "Plane Above"],
    ["Bell 407", "Heli Above"],
    ["Eurocopter AS350", "Heli Above"],
    ["Robinson R44", "Heli Above"],
    ["Enstrom 480", "Heli Above"],
    [null, "Plane Above"], [42, "Plane Above"],
  ]) {
    const { sent, writes } = await deliver({ payload: { tail: "NTEST", model } });
    assert.deepEqual(sent, [{ token: "fake-token", title, body: "NTEST took flight",
      aircraftTail: "NTEST", url: "/map?tail=NTEST", tag: "flight-fake-delivery" }]);
    assert.deepEqual(writes.at(-1).params, ["fake-delivery", "sent"]);
  }
});

test("disabled, excluded, wrong-state, expired and completed deliveries still do not send", async () => {
  for (const override of [
    { enabled: false }, { preference: "CA" }, { exclusions: { WA: ["NTEST"] } },
    { occurred_at: new Date(Date.now() - 31 * 60_000).toISOString() },
    { transport: "webpush" }, { status: "sent" },
  ]) assert.deepEqual((await deliver(override)).sent, []);
});

test("unregistered tokens still disable the endpoint", async () => {
  const { writes } = await deliver({}, "unregistered");
  assert.match(writes[0].sql, /update push_endpoints set enabled=false/);
  assert.deepEqual(writes[0].params, ["fake-endpoint"]);
  assert.deepEqual(writes.at(-1).params, ["fake-delivery", "expired"]);
});

test("patch rejects changed or already patched bundles", () => {
  assert.throws(() => restoreTakeoffCopy(patched), /differs from the reviewed version/);
  assert.throws(() => restoreTakeoffCopy(original.replace('title: "Aircraft airborne"', 'title: "Changed"')));
});

test("only the notification copy and its isolated helper change", () => {
  const helperEnd = patched.indexOf("async function deliver(db, id, send) {", start);
  const withoutHelper = patched.slice(0, start) + patched.slice(helperEnd);
  assert.equal(withoutHelper.replace(
    "        ...OosTakeoffCopy.takeoffNotificationCopy(tail, d6.payload.model),",
    '        title: "Aircraft airborne",\n        body: tail + " took flight",',
  ), original);
});
