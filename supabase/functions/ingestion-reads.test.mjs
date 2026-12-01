import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('./oos-ingest/index.js', import.meta.url), 'utf8');
const cacheCode = source.slice(source.indexOf('let cachedIngestionCatalog;'), source.indexOf('runtime.serve('));
test('a worker refreshes after edits and a failed revision check never serves stale rows', async () => {
  const context = vm.createContext({ SUPPORTED_STATE_CODES: ['WA'] });
  vm.runInContext(cacheCode, context);
  const revisions = [];
  const replies = [
    { data: { revision: 'a', rows: [{ tail: 'N1' }] } },
    { data: { revision: 'a', rows: null } },
    { error: { message: 'offline' } },
    { data: { revision: 'b', rows: [{ tail: 'N2' }] } },
    { data: { revision: 'c', rows: null } },
    { data: { revision: 'c', rows: [] } }
  ];
  const db = { rpc(name, args) {
    assert.equal(name, 'read_aircraft_ingestion_catalog');
    assert.deepEqual(args.supported_states, ['WA']);
    revisions.push(args.known_revision);
    return replies.shift();
  } };
  const first = await context.readIngestionCatalog(db);
  assert.equal((await context.readIngestionCatalog(db)), first);
  await assert.rejects(context.readIngestionCatalog(db), /offline/);
  assert.deepEqual(await context.readIngestionCatalog(db), [{ tail: 'N2' }]);
  await assert.rejects(context.readIngestionCatalog(db), /Missing ingestion catalog rows/);
  assert.deepEqual(await context.readIngestionCatalog(db), []);
  assert.deepEqual(revisions, [null, 'a', 'a', 'a', 'b', 'b']);
});
