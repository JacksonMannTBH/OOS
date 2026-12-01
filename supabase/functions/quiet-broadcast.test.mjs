import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const src = readFileSync(new URL('./oos-ingest/index.js', import.meta.url), 'utf8');
const helpers = src.slice(src.indexOf('const LIVE_CHECKPOINT_KEY'), src.indexOf('async function broadcastLiveStates'));
const api = vm.createContext({ crypto, TextEncoder });
vm.runInContext(helpers, api);

test('wall clocks can advance quietly while flight, catalog and feed changes wake the state', async () => {
  const row = { tail: 'N1', lat: 45, observed_at: 'T1', airborne: true, flight_session_id: 'one' };
  const snapshot = { source_ok: true, fetched_at: 1, aircraft: [row] };
  const baseline = await api.liveSnapshotDigest(snapshot);
  assert.equal(await api.liveSnapshotDigest({ ...snapshot, fetched_at: 2,
    aircraft: [{ ...row, as_of: 2, last_seen_min: 1, time_aloft_min: 1 }] }), baseline);
  for (const changes of [{lat: 46}, {observed_at: 'T2'}, {airborne: false}, {flight_session_id: 'two'}, {operator: 'new'}]) {
    assert.notEqual(await api.liveSnapshotDigest({ ...snapshot, aircraft: [{ ...row, ...changes }] }), baseline);
  }
  assert.notEqual(await api.liveSnapshotDigest({ ...snapshot, source_ok: false }), baseline);
});

test('quiet ticks bridge the last delivered cursor on keepalive or immediate new data', () => {
  const previous = { digest: 'same', sentAt: 1000, sentCursor: 100, checkedCursor: 100 };
  const plan = (elapsed, cursor, base, digest = 'same', points = false) =>
    api.planStateBroadcast(previous, digest, points, 1000 + elapsed, cursor, base);
  assert.equal(plan(15000, 101, 100).send, false);
  previous.checkedCursor = 101;
  assert.equal(plan(30000, 102, 101).send, false);
  previous.checkedCursor = 102;
  for (const update of [plan(45000, 103, 102), plan(32000, 103, 102, 'changed'), plan(32000, 103, 102, 'same', true)]) {
    assert.equal(update.send, true);
    assert.equal(update.baseCursor, 100);
  }
});

test('lost progress, initial startup and a missed publish preserve recovery semantics', () => {
  const previous = { digest: 'same', sentAt: 1000, sentCursor: 100, checkedCursor: 102 };
  for (const checkpoint of [undefined, previous]) {
    const plan = api.planStateBroadcast(checkpoint, 'same', false, 46000, 105, 104);
    assert.equal(plan.send, true);
    assert.equal(plan.baseCursor, 104);
  }
});
